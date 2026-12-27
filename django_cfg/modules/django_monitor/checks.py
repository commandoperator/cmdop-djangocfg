from typing import Any

from django.core import checks


@checks.register("django_cfg")
def check_letters_have_a_reader(app_configs: Any, **kwargs: Any) -> list[checks.CheckMessage]:
    """django_cfg.W079: alerts by mail are switched on and reach nobody."""
    from django_cfg.core.state.registry import get_current_config

    config = get_current_config()
    if config is None or not getattr(config, "alerts_by_email", False) or config.admin_emails:
        return []
    return [checks.Warning("alerts_by_email is on, but admin_emails is empty: the monitor's alerts reach nobody.",
                           hint="Name at least one address in admin_emails, then try `manage.py monitor_test_letter`.", id="django_cfg.W079")]
