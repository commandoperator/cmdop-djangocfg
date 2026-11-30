"""Module-status dashboard callback."""

from . import module_status


def modules_tab(request) -> dict:
    from django_cfg.core.state import get_current_config

    base = (
        "django_overview/iframe_base.html"
        if request.GET.get("iframe") == "1"
        else "django_dashboard/base.html"
    )
    return {"overview_base": base, "modules": module_status.collect(get_current_config())}
