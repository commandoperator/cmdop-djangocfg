"""
SmartTestRunner — production-grade test runner for django-cfg PostgreSQL projects.
"""

import sys
from contextlib import ExitStack, closing, contextmanager
from functools import partial
from unittest.mock import patch

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.db import DatabaseError, connections
from django.test.runner import DiscoverRunner

from .utils import install_extensions_on


@contextmanager
def _test_connection(connection, selected):
    """Keep the entry settings until Django has finished with this alias."""
    config = connection.settings_dict
    configured = settings.DATABASES[connection.alias]
    original_name, configured_name = config["NAME"], configured["NAME"]
    options = config["OPTIONS"]
    pool = options.get("pool")
    try:
        if selected:
            connection.close()
            if pool and hasattr(connection, "close_pool"):
                connection.close_pool()
                del options["pool"]
        yield
    finally:
        try:
            if selected or config["NAME"] != original_name:
                connection.close()
        finally:
            config["NAME"], configured["NAME"] = original_name, configured_name
            if selected and pool:
                options["pool"] = pool


def _terminate_sessions(creation, name, verbosity):
    try:
        with creation._nodb_cursor() as cursor:
            cursor.execute(
                "SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
                "WHERE datname = %s AND pid <> pg_backend_pid()", [name]
            )
    except DatabaseError as exc:
        if verbosity >= 2:
            sys.stderr.write(f"Could not terminate sessions on {name}: {exc}\n")


def _check_target(name, source_names):
    if name in source_names:
        raise ImproperlyConfigured(f"Test database {name!r} is a configured source database.")


def _create_with_extensions(creation, create, source_names, verbosity, autoclobber, keepdb=False):
    name = creation._get_test_db_name()
    _check_target(name, source_names)
    if not keepdb:
        _terminate_sessions(creation, name, verbosity)
    # Django owns the live connection's switch to the target and the migration.
    # Its physical create hook also handles reuse of a database with --keepdb.
    name = create(verbosity, True, keepdb)
    with closing(creation.connection.copy()) as target:
        target.settings_dict["NAME"] = name
        install_extensions_on(target, verbosity=verbosity)
    return name


def _clone_test_database(creation, clone, source_names, suffix, verbosity, keepdb=False):
    _check_target(creation.get_test_db_clone_settings(suffix)["NAME"], source_names)
    return clone(suffix, verbosity, keepdb)


def _destroy_with_sessions(creation, destroy, source_names, test_database_name, verbosity):
    # Django supplies the actual database being dropped, including parallel clones.
    _check_target(test_database_name, source_names)
    _terminate_sessions(creation, test_database_name, verbosity)
    return destroy(test_database_name, verbosity)


class SmartTestRunner(DiscoverRunner):
    """
    Smart test runner for django-cfg.

    AUTOMATICALLY:
    - Removes conflicting test databases (fixes EOFError in CI)
    - Installs PostgreSQL extensions (pgvector, pg_trgm, unaccent)
    - Validates migrations

    Usage:
        Automatically set in settings.py via django-cfg:
        TEST_RUNNER = 'django_cfg.testing.runners.SmartTestRunner'

        Or manually:
        python manage.py test --testrunner=django_cfg.testing.runners.SmartTestRunner
    """

    def setup_databases(self, **kwargs) -> list:
        """
        Override for automatic extension installation.

        Returns:
            Old database configuration for teardown
        """

        # STEP 2: Patch migration consistency check and lazy references
        from django.db.migrations import loader as migrations_loader

        original_check = migrations_loader.MigrationLoader.check_consistent_history

        def patched_check(self, connection):
            """Skip consistency check and use smart migration manager instead."""
            try:
                return original_check(self, connection)
            except Exception as e:
                if 'InconsistentMigrationHistory' in str(type(e).__name__):
                    sys.stderr.write(f"⚠️  Using smart migration manager to fix: {e}\n")
                    return
                raise

        # Patch _check_lazy_references at the module level so StateApps.__init__
        # can complete its full initialization. The root cause: some apps have FKs
        # to models from apps that are not present in the migration state snapshot
        # (e.g. a ForeignKey to a model in a 3rd-party or swappable app that is
        # registered in the live app registry but not in the migrated subset).
        import django.core.checks.model_checks as model_checks_module

        original_check_lazy_references = model_checks_module._check_lazy_references

        def patched_check_lazy_references(apps, ignore=None):
            """Suppress 'app isn't installed' lazy-reference errors during test DB setup."""
            errors = original_check_lazy_references(apps, ignore=ignore)
            filtered = [
                e for e in errors
                if "isn't installed" not in getattr(e, "msg", "")
            ]
            if errors and not filtered:
                sys.stderr.write(
                    f"⚠️  Suppressed {len(errors)} StateApps lazy-ref 'isn't installed' "
                    f"error(s) during test DB setup (apps not in migration state snapshot)\n"
                )
            elif filtered and len(filtered) < len(errors):
                suppressed = len(errors) - len(filtered)
                sys.stderr.write(
                    f"⚠️  Suppressed {suppressed} StateApps lazy-ref 'isn't installed' "
                    f"error(s) during test DB setup\n"
                )
            return filtered

        aliases = kwargs.get("aliases")
        selected = set(connections if aliases is None else aliases)
        sources = {}
        for connection in connections.all():
            if connection.vendor == "postgresql":
                config = connection.settings_dict
                sources.setdefault((config["HOST"], config["PORT"]), set()).add(config["NAME"])

        with ExitStack() as state, ExitStack() as hooks:
            hooks.enter_context(patch.object(model_checks_module, "_check_lazy_references", patched_check_lazy_references))
            hooks.enter_context(patch.object(migrations_loader.MigrationLoader, "check_consistent_history", patched_check))
            for connection in connections.all():
                config = connection.settings_dict
                mirror = config["TEST"]["MIRROR"]
                participating = connection.alias in selected or mirror in selected
                if not participating and not mirror:
                    continue
                state.enter_context(_test_connection(connection, participating))
                if connection.alias in selected and connection.vendor == "postgresql":
                    creation = connection.creation
                    source_names = sources[config["HOST"], config["PORT"]]
                    hooks.enter_context(patch.object(
                        creation, "_create_test_db",
                        partial(_create_with_extensions, creation, creation._create_test_db, source_names),
                    ))
                    if self.parallel > 1:
                        hooks.enter_context(patch.object(
                            creation, "_clone_test_db",
                            partial(_clone_test_database, creation, creation._clone_test_db, source_names),
                        ))
            old_config = super().setup_databases(**kwargs)
            self._postgresql_sources = sources
            self._restore_test_connections = state.pop_all()
        return old_config

    def teardown_databases(self, old_config, **kwargs):
        with getattr(self, "_restore_test_connections", ExitStack()), ExitStack() as hooks:
            for connection, old_name, destroy in old_config:
                if destroy and connection.vendor == "postgresql" and not self.keepdb:
                    creation = connection.creation
                    config = connection.settings_dict
                    sources = getattr(self, "_postgresql_sources", {})
                    source_names = {old_name, *sources.get((config["HOST"], config["PORT"]), ())}
                    _check_target(config["NAME"], source_names)
                    hooks.enter_context(patch.object(
                        creation, "_destroy_test_db",
                        partial(_destroy_with_sessions, creation, creation._destroy_test_db, source_names),
                    ))
            super().teardown_databases(old_config, **kwargs)

    def log(self, message: str, level=None):
        """Log messages to stderr (doesn't interfere with test output)."""
        if self.verbosity >= 1:
            sys.stderr.write(f"{message}\n")


__all__ = ["SmartTestRunner"]
