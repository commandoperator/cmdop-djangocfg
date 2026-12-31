"""System check for the rules that send an app's tables to another database.

django_cfg.W089  A rule names an app label that no installed app has: it does nothing, and the tables stand in "default".
                 `migrate --database=<other>` made nothing there and still marked the app's migrations as done, so after the name is
                 corrected `migrate` finds nothing to do and the first query says that the relation does not exist (seen live).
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
