"""MCP configuration — what agents may reach, and under which key.

Split out of ``api/settings/config.py`` into its own module for the same
reason ``admin.py``/``background.py``/``openapi.py`` were: it is a self
contained declaration that does not need reading to understand how the
project boots.

MCP config is intentionally declared here rather than auto-discovered from a
project ``mcp/`` package — one declaration, nothing to disagree with.

``DEMO__PUBLIC_MCP=true`` adds the public profile people connect their own agents to: the setup pill
(``McpSetupButton``) copies one line, a signed-in person's line carries a one-time setup code, and agents that
sign in themselves use OAuth with the consent page at ``<site>/connect/mcp/authorize`` (``McpConsentPage``).
Off (the default) the sample serves only the operator surface, as before.
"""

from __future__ import annotations

import secrets

from django_cfg import (
    DjangoMCPModuleConfig,
    MCPCommandMCPConfig,
    MCPIntrospectionConfig,
    MCPRedactionConfig,
)

from api.environment import env


def _operator_key() -> str:
    """The key from the environment. Without one a random key that nobody knows: a key written here would be public."""
    return env.mcp.access_key or secrets.token_urlsafe(32)


def build_mcp_config():
    """Build the project's MCP config. Called once, from ``config.py``."""
    if not DjangoMCPModuleConfig:
        return None
    if env.demo.public_mcp:
        return _with_public_profile()

    return DjangoMCPModuleConfig(
        enabled=True,
        access_key=_operator_key(),
        introspection=MCPIntrospectionConfig(enabled=True, expose_urls=True),
        exposed_apps={},
        commands=MCPCommandMCPConfig(
            enabled=False,
            allowed_commands=[],
            timeout_seconds=30,
        ),
        redaction=MCPRedactionConfig(
            enabled=True,
            mode="REDACT",
            custom_patterns={},
        ),
    )


def _with_public_profile():
    from django_cfg.modules.django_mcp.config_builder import MCPConfigBuilder

    mcp = MCPConfigBuilder()
    mcp.set_access_key(_operator_key())  # the operator surface
    mcp.enable_introspection(expose_urls=True)
    # Each person's own account: the setup code, or OAuth with the consent page on the site.
    mcp.enable_public_profile(oauth=True, oauth_issuer=env.app.api_url)

    @mcp.tool(
        name="get_site_info",
        description="Name and framework version of this site. Use it to check that the connection works.",
        read_only=True,
        public=True,
    )
    def get_site_info(ctx) -> str:
        from importlib.metadata import version

        return f"{env.app.name} on Django CFG {version('django-cfg')}"

    return mcp.build()
