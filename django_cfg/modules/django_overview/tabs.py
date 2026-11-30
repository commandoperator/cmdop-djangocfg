"""Built-in module-status tab for the admin dashboard resolver."""

from __future__ import annotations

from django_cfg.modules.django_dashboard.models import DashboardTab

MODULES_SLUG = "modules"


def get_dashboard_tabs(config=None) -> list[DashboardTab]:
    """Keep operational status independent of MCP configuration."""
    return [
        DashboardTab(
            slug=MODULES_SLUG,
            title="Modules",
            icon="widgets",
            template="django_overview/modules_tab.html",
            callback="django_cfg.modules.django_overview.views.modules_tab",
            superuser_only=True,
        )
    ]
