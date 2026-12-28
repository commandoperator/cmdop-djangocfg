from typing import Any

from django.core import checks
from django.utils.module_loading import import_string


@checks.register("django_cfg")
def check_forms(app_configs: Any, **kwargs: Any) -> list[checks.CheckMessage]:
    """django_cfg.E083: a function of a form check is missing. django_cfg.W078: nothing runs the checks."""
    from django_cfg.core.state.registry import get_current_config

    config = get_current_config()
    found: list[checks.CheckMessage] = []
    forms = getattr(config, "form_checks", None) or []
    for form in forms:
        for path in filter(None, (form.lead, form.clean)):
            try:
                import_string(path)
            except ImportError as exc:
                found.append(checks.Error(f"form check {form.name!r}: {path} cannot be imported: {exc}", id="django_cfg.E083"))
    rq = getattr(config, "django_rq", None)
    if forms and not (rq is not None and rq.enabled):
        found.append(checks.Warning(
            "form_checks is set, but django_rq is not enabled: nothing runs them.",
            hint="Enable django_rq, or run `manage.py form_check --tick` every five minutes and put django_cfg.W078 into SILENCED_SYSTEM_CHECKS.",
            id="django_cfg.W078"))
    return found
