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


#: Keys that stand in public examples: everybody knows them.
PUBLISHED_KEYS = frozenset({"dev-key-test"})


@checks.register("django_cfg")
def check_keys_are_secret(app_configs: Any, **kwargs: Any) -> list[checks.CheckMessage]:
    """django_cfg.E084: a key from a public example opens this server. django_cfg.W080: a key is short enough to be guessed."""
    from django.conf import settings

    from django_cfg.core.state.registry import get_current_config

    mcp = getattr(get_current_config(), "mcp", None)
    if settings.DEBUG or mcp is None or not mcp.enabled:
        return []
    found: list[checks.CheckMessage] = []
    for name, profile in mcp.profiles.items():
        keys = {profile.access_key, *(extra.access_key for extra in profile.extra_keys)} - {None}
        if keys & PUBLISHED_KEYS:
            found.append(checks.Error(
                f"The MCP profile {name!r} takes a key that stands in a public example: anybody can use its tools.",
                hint="Set a key of your own, for example from `openssl rand -hex 32`, by the environment (MCP__ACCESS_KEY).", id="django_cfg.E084"))
        elif any(len(key) < 16 for key in keys):
            found.append(checks.Warning(
                f"A key of the MCP profile {name!r} has fewer than 16 characters.",
                hint="Take a longer one, for example from `openssl rand -hex 32`.", id="django_cfg.W080"))
    return found


@checks.register("django_cfg")
def check_signing_key_is_its_own(app_configs: Any, **kwargs: Any) -> list[checks.CheckMessage]:
    """django_cfg.E085: the MCP signing key is SECRET_KEY again, so it separates nothing."""
    from django.conf import settings

    from django_cfg.core.state.registry import get_current_config

    mcp = getattr(get_current_config(), "mcp", None)
    key = getattr(mcp, "signing_key", None)
    if key is None or key.get_secret_value() not in {settings.SECRET_KEY, *settings.SECRET_KEY_FALLBACKS}:
        return []
    return [checks.Error(
        "The MCP signing key is the project's SECRET_KEY.",
        hint="Give it a value of its own, for example from `openssl rand -hex 32`, the same in the web and the MCP process.", id="django_cfg.E085")]
