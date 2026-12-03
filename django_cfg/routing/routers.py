"""
Database Router for Django Config Toolkit

Simple and reliable database routing.
"""

from django.conf import settings


class DatabaseRouter:
    """
    Simple database router that routes based on app labels.
    
    Uses DATABASE_ROUTING_RULES setting to determine which apps
    should use which databases.
    """

    @staticmethod
    def _test_environment_active() -> bool:
        # DiscoverRunner and pytest-django call setup_test_environment before
        # setup_databases and tear it down afterwards (Django 5.2–6.1).
        # This private marker is intentionally isolated here: IS_TEST/DEBUG
        # also describe real staging processes and cannot authorize DDL.
        from django.test.utils import _TestState

        return hasattr(_TestState, "saved_data")

    @classmethod
    def _resolve_alias(cls, alias: str) -> str:
        """Collapse an actual test mirror, including its migration bootstrap."""
        databases = getattr(settings, 'DATABASES', {})
        mirror = databases.get(alias, {}).get('TEST', {}).get('MIRROR')
        if not mirror or not cls._test_environment_active():
            return alias

        from django.db import connections
        try:
            secondary = connections[alias]
            primary = connections[mirror]
            source_name = primary.settings_dict.get('NAME')
            mirror_name = secondary.settings_dict.get('NAME')
            # Django mutates the primary NAME before migrate, and calls
            # set_as_test_mirror only afterwards. Generated PostgreSQL test
            # settings name the test DB explicitly; SQLite's creation helper
            # resolves its in-memory URI. Neither path opens a connection.
            test_name = primary.creation._get_test_db_name()
        except (KeyError, AttributeError):
            return alias
        if source_name and (source_name == test_name or source_name == mirror_name):
            return mirror
        return alias

    def db_for_read(self, model, **hints):
        """Route reads to correct database."""
        rules = getattr(settings, 'DATABASE_ROUTING_RULES', {})
        alias = rules.get(model._meta.app_label)
        return self._resolve_alias(alias) if alias else None

    def db_for_write(self, model, **hints):
        """Route writes to correct database."""
        rules = getattr(settings, 'DATABASE_ROUTING_RULES', {})
        alias = rules.get(model._meta.app_label)
        return self._resolve_alias(alias) if alias else None

    def allow_relation(self, obj1, obj2, **hints):
        """
        Allow relations between objects.

        - If both objects are routed: only allow if they're in the same database
        - If one or both objects are NOT routed (e.g., User in default): allow
          (This enables cross-database ForeignKeys for shared models like User)
        """
        rules = getattr(settings, 'DATABASE_ROUTING_RULES', {})
        db1 = rules.get(obj1._meta.app_label)
        db2 = rules.get(obj2._meta.app_label)

        # If both are routed, they must be in the same database
        if db1 and db2:
            return db1 == db2

        # If one or both are not routed (e.g., User in default db), allow the relation
        # This enables routed apps (blog, shop) to have ForeignKeys to shared models (User)
        return True

    def allow_migrate(self, db, app_label, **hints):
        """Allow migrations to correct database."""
        rules = getattr(settings, 'DATABASE_ROUTING_RULES', {})
        target_db = rules.get(app_label)

        if target_db:
            # This app IS configured in the rules.
            if db == target_db:
                return True
            # Admit DDL on the mirror source only while Django is actually
            # using the shared test database, never from TEST.MIRROR alone.
            return self._resolve_alias(target_db) == db
        elif db in rules.values():
            # This app is NOT configured, but the target DB is used by other apps
            return db == 'default'

        # Allow migration to default
        return None
