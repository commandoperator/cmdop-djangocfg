"""System checks of the lead delivery."""

from typing import Any

from django.core import checks


@checks.register("django_cfg")
def check_somebody_sends(app_configs: Any, **kwargs: Any) -> list[checks.CheckMessage]:
    """django_cfg.W077: leads are kept, and no worker is configured that sends them."""
    from django_cfg.core.state.registry import get_current_config

    from .__cfg__ import receivers_of

    config = get_current_config()
    if config is None or not receivers_of(config):
        return []
    rq = getattr(config, "django_rq", None)
    if rq is not None and rq.enabled:
        return []
    return [checks.Warning(
        "A lead receiver is set, but django_rq is not enabled: leads are kept and nothing sends them.",
        hint="Enable django_rq, or run `manage.py leads_deliver` every minute and put django_cfg.W077 into SILENCED_SYSTEM_CHECKS.",
        id="django_cfg.W077",
    )]
