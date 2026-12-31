"""System check for the rules that send an app's tables to another database.

django_cfg.W089  A rule names an app label that no installed app has: it does nothing, and the tables stand in "default".
                 `migrate --database=<other>` made nothing there and still marked the app's migrations as done, so after the name is
                 corrected `migrate` finds nothing to do and the first query says that the relation does not exist (seen live).
django_cfg.W090  (``check --database <name>``, and before every ``migrate``) All migrations of an app are marked as done in a database, and a
                 table of it is not there. A warning and not an error: ``migrate`` refuses to run beside an error, and it is the way out.
"""

from __future__ import annotations

from difflib import get_close_matches

from django.apps import apps
from django.conf import settings
from django.core.checks import Tags, Warning, register


def _meant(name: str) -> str | None:
    """The label that was probably meant: a module's name where its label differs (``django_leads`` is ``django_cfg_leads``), else a near spelling."""
    for app in apps.get_app_configs():
        if name in (app.name, app.name.rpartition(".")[2]):
            return app.label
    near = get_close_matches(name, [app.label for app in apps.get_app_configs()], n=1, cutoff=0.8)
    return near[0] if near else None


@register(Tags.models)
def check_database_rules(app_configs, **kwargs):
    labels, found = {app.label for app in apps.get_app_configs()}, []
    for name, alias in sorted(getattr(settings, "DATABASE_ROUTING_RULES", {}).items()):
        if name in labels:
            continue
        meant = _meant(name)
        found.append(Warning(
            f"The database {alias!r} names the app {name!r}, and no installed app has that label. The rule does nothing.",
            hint=(f"Its label is {meant!r}. The new name alone breaks the app: its tables and rows stand in \"default\", and {alias!r} has its migrations "
                  f"marked as done though no table was made there. With the new name in place and before anything runs with it: "
                  f"`migrate {meant} zero --fake --database={alias}`, then `migrate {meant} --database={alias}`, then move the rows."
                  if meant else "Use the app's label (AppConfig.label), or drop the name if the app is gone."),
            id="django_cfg.W089",
        ))
    return found


@register(Tags.database)
def check_tables_stand(app_configs=None, databases=None, **kwargs):
    from django.db import DatabaseError, connections, router
    from django.db.migrations.loader import MigrationLoader

    found = []
    for alias in databases or ():
        connection = connections[alias]
        try:
            loader = MigrationLoader(connection)
            there = {name.lower() for name in connection.introspection.table_names(include_views=True)}
        except DatabaseError:
            continue  # no such database yet, or no right to look: not this check's business
        waiting = {app for app, name in loader.graph.nodes if (app, name) not in loader.applied_migrations}
        for app in app_configs or apps.get_app_configs():
            if app.label not in loader.migrated_apps or app.label in waiting:
                continue
            missing = sorted({
                model._meta.db_table for model in app.get_models(include_auto_created=True)
                if model._meta.can_migrate(connection) and not model._meta.swapped and router.allow_migrate_model(alias, model)
                and "." not in model._meta.db_table  # a table in a schema of its own is not in the list
                and model._meta.db_table.lower() not in there
            })
            if missing:
                found.append(Warning(
                    f"Database {alias!r}: every migration of {app.label!r} is marked as done, and there is no table {', '.join(missing[:5])}.",
                    hint=(f"Was the app sent to this database by a rule that is new? Then the record is false: `migrate {app.label} zero --fake --database={alias}`, "
                          f"then `migrate {app.label} --database={alias}`. If only some of its tables are missing, look for a model without a migration first."),
                    id="django_cfg.W090",
                ))
    return found
