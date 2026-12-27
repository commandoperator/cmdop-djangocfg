"""
The installed extensions this project lists (DjangoConfig.extensions): version, commit, what `migrate` would run, missing secrets,
and whether `manage.py check` passes in this process. Reads only.

Usage:
    python manage.py extensions
    python manage.py extensions --json
"""

from __future__ import annotations

import json
from importlib.metadata import PackageNotFoundError, distribution
from typing import Any

from django.apps import apps
from django.core import checks
from django.core.management.base import BaseCommand
from django.db import DEFAULT_DB_ALIAS, DatabaseError, connections

from django_cfg.models.django.extension import Extension


def _source(ext: Extension) -> dict[str, str | None]:
    """Version of the installed package; for one from git also the commit and the tag or branch it was asked by (PEP 610)."""
    found: dict[str, str | None] = {"version": None, "commit": None, "asked_by": None}
    if not ext.distribution:
        return found
    try:
        package = distribution(ext.distribution)
    except PackageNotFoundError:
        return found
    found["version"] = package.version
    vcs = json.loads(package.read_text("direct_url.json") or "{}").get("vcs_info") or {}
    return found | {"commit": vcs.get("commit_id"), "asked_by": vcs.get("requested_revision")}


def _labels(ext: Extension) -> list[str]:
    entries = set(ext.apps())
    return [c.label for c in apps.get_app_configs() if {c.name, f"{type(c).__module__}.{type(c).__qualname__}"} & entries]


def _pending(labels: list[str], database: str) -> list[str]:
    from django.db.migrations.loader import MigrationLoader

    loader = MigrationLoader(connections[database])
    return sorted(f"{app}.{name}" for app, name in loader.graph.nodes if app in labels and (app, name) not in loader.applied_migrations)


def describe(ext: Extension, database: str = DEFAULT_DB_ALIAS) -> dict[str, Any]:
    labels = _labels(ext)
    try:
        pending: list[str] | None = _pending(labels, database)
    except DatabaseError:  # no connection, or this user may not read django_migrations
        pending = None
    return {
        "name": ext.name,
        **_source(ext),
        "mount": ext.mount,
        "admin": ext.admin,
        "apps": labels,
        "routes": [f"{ext.mount}/{route.path}" for route in ext.routes()],
        "pending_migrations": pending,
        "missing_secrets": ext.missing_secrets(),
    }


def check_errors() -> list[str]:
    """What stops `manage.py check`: of the whole project, since a clash shows at either side."""
    try:
        found = checks.run_checks()
    except Exception as exc:  # noqa: BLE001 - a URLconf that does not load raises instead of reporting
        return [f"{type(exc).__name__}: {exc}"]
    return [f"{m.id}: {m.obj or ''} {m.msg}".replace(":  ", ": ") for m in found if m.is_serious() and not m.is_silenced()]


class Command(BaseCommand):
    help = "Show the installed extensions: version, commit, migrations that would run, missing secrets. Changes nothing"

    # Shows what is there, also when a check of the project fails.
    requires_system_checks: list[str] = []

    def add_arguments(self, parser):
        parser.add_argument("--json", action="store_true", help="Output in JSON format")
        parser.add_argument("--database", default=DEFAULT_DB_ALIAS, help="Database whose migrations are compared (default: default)")

    def handle(self, *args, **options):
        from django_cfg.extensions.runtime import listed_extensions

        found = [describe(ext, options["database"]) for ext in listed_extensions()]
        errors = check_errors()
        for ext in found:
            ext["check_errors"] = errors
        if options["json"]:
            self.stdout.write(json.dumps(found, indent=2))
            return
        if not found:
            self.stdout.write("DjangoConfig.extensions lists none.")
        for ext in found:
            self._show(ext)
        if errors:
            self.stdout.write(self.style.ERROR(f"check fails, errors: {len(errors)}. The first: {errors[0]}"))
        else:
            self.stdout.write("check passes")

    def _show(self, ext: dict[str, Any]) -> None:
        version = ext["version"] or "version unknown"
        if ext["commit"]:
            version += f" (git {ext['asked_by'] + ', ' if ext['asked_by'] else ''}{ext['commit'][:12]})"
        self.stdout.write(self.style.MIGRATE_HEADING(f"{ext['name']}  {version}"))
        self.stdout.write(f"  apps        {', '.join(ext['apps']) or 'none'}")
        self.stdout.write(f"  routes      {', '.join(ext['routes']) or 'none in this process'}")
        self.stdout.write(f"  admin       {'on' if ext['admin'] else 'off'}")
        pending = ext["pending_migrations"]
        if pending is None:
            self.stdout.write(self.style.WARNING("  migrations  unknown: the database cannot be read"))
        elif pending:
            self.stdout.write(self.style.WARNING(f"  migrations  {len(pending)} to run: {', '.join(pending)}"))
        else:
            self.stdout.write("  migrations  all applied")
        if ext["missing_secrets"]:
            self.stdout.write(self.style.ERROR(f"  secrets     missing: {', '.join(ext['missing_secrets'])}"))
        else:
            self.stdout.write("  secrets     all there")
