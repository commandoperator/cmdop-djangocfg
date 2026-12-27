"""System checks of the MCP server."""

from typing import Any

from django.core import checks


@checks.register("django_cfg")
def check_tool_names(app_configs: Any, **kwargs: Any) -> list[checks.CheckMessage]:
    """django_cfg.W076: two different tools have one name, and an assistant gets only the last."""
    from .tools.base import tool_registry

    return [
        checks.Warning(
            f"The MCP tool name {name!r} is taken more than once: {', '.join(places)}. Only {places[-1]} is served.",
            hint="Give one of them another name. If the replacement is meant, put django_cfg.W076 into SILENCED_SYSTEM_CHECKS.",
            id="django_cfg.W076",
        )
        for name, places in tool_registry.clashes.items()
    ]
