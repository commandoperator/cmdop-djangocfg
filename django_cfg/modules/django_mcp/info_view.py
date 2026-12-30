"""MCP Server Info View — server metadata and the tool listing.

The listing is a capability map (tool names, descriptions, input schemas), so
it needs the same credential as JSON-RPC on the same profile. There is no
opt-out and no unauthenticated MCP route: anything unauthenticated would
publish what the keyed endpoint withholds.
"""

import logging
from django.http import JsonResponse
from rest_framework.views import APIView
from rest_framework.permissions import AllowAny

from django_cfg.modules.django_mcp.agent_model import agent_model
from django_cfg.modules.django_mcp.auth import authenticate, challenge, presented_credential
from django_cfg.modules.django_mcp.handlers.initialize import resolve_instructions, resolve_server_name
from django_cfg.modules.django_mcp.registries import prompt_registry, resource_registry
from django_cfg.modules.django_mcp.handlers.tools import tool_registry
from django_cfg.modules.django_mcp.throttling import MCPRateThrottle, note_outcome

logger = logging.getLogger(__name__)


class MCPInfoView(APIView):
    """
    GET /cfg/mcp/info/

    Returns server metadata and all available tools in one request.
    Faster than JSON-RPC initialize + tools/list (single HTTP GET).

    Response:
    {
        "server": {
            "name": "my_project",
            "version": "1.0.0",
            "protocol": "2025-03-26",
            "description": "..."
        },
        "instructions": "...",
        "resources": [{"uri": "...", "name": "...", "description": "..."}],
        "prompts": [{"name": "...", "description": "..."}],
        "tools": [
            {
                "name": "get_billing_plans",
                "description": "...",
                "input_schema": {...}
            }
        ],
        "total_tools": 24
    }
    """
    # Out of every OpenAPI document whatever the project's DEFAULT_SCHEMA_CLASS: DRF drops a view whose
    # schema is None before drf-spectacular asserts its AutoSchema (check --deploy, drf_spectacular.E001).
    schema = None

    # The VIEW stays reachable without DRF auth: it must be able to answer 401
    # itself. A permission class here would produce DRF's own 403, which tells
    # an MCP client nothing about the header it should have sent.
    permission_classes = [AllowAny]
    # Throttled too: this endpoint walks the tool registry and, on a public
    # profile, is the one an anonymous client hits first.
    throttle_classes = [MCPRateThrottle]

    #: Profile this view serves; see ``MCPView.profile``.
    profile: str | None = None

    def _get_profile(self, mcp_config=None):
        """The profile answering this request, or ``None``. Without an argument, as the throttle asks, from the live config."""
        try:
            if mcp_config is None:
                from django_cfg.core.state import get_current_config

                mcp_config = getattr(get_current_config(), "mcp", None)
            if self.profile is None:
                from .__cfg__ import root_profile

                return root_profile(mcp_config)
            return (getattr(mcp_config, "profiles", None) or {}).get(self.profile)
        except Exception:
            return None

    def _authenticated_user(self, request, mcp_config):
        """Same credential check as the JSON-RPC path; never raises."""
        try:
            profile = self._get_profile(mcp_config)
            if profile is None and (self.profile is not None or getattr(mcp_config, "profiles", None)):
                return None
            credentials = profile or mcp_config
        except Exception:
            return None
        return authenticate(presented_credential(request), credentials, config=mcp_config, request=request)

    def _authorized(self, request, mcp_config) -> bool:
        """Compatibility for existing callers; listing retains the identity."""
        return self._authenticated_user(request, mcp_config) is not None

    def get(self, request):
        from django_cfg.core.state import get_current_config
        config = get_current_config()
        mcp_config = config.mcp if config and config.mcp else None

        user = self._authenticated_user(request, mcp_config)
        note_outcome(request, user is not None)
        if user is None:
            response = JsonResponse(
                {
                    "detail": (
                        "Unauthorized: a valid X-MCP-Access-Key header is "
                        "required to list this server's tools."
                    )
                },
                status=401,
            )
            # RFC 7235 §3.1 makes the header mandatory on a 401. `challenge()`
            # answers `Bearer` only on a profile that serves OAuth discovery;
            # elsewhere it is `MCPAccessKey`, so clients do not go looking for
            # `/.well-known/oauth-protected-resource` that is not there.
            try:
                response["WWW-Authenticate"] = challenge(
                    request, self._get_profile(mcp_config) or mcp_config
                )
            except Exception:
                response["WWW-Authenticate"] = 'MCPAccessKey realm="mcp", header="X-MCP-Access-Key"'
            return response

        server_info = {
            "name": resolve_server_name(getattr(mcp_config, "server_name", None)),
            "version": "1.0.0",
            "protocol": "2025-03-26",
            "description": (
                f"MCP server for {config.project_name if config else 'this project'} — "
                "AI agents can query models, execute commands, and introspect the application."
            ),
        }

        if mcp_config:
            server_info["introspection_enabled"] = getattr(
                mcp_config.introspection if hasattr(mcp_config, 'introspection') else {},
                'enabled', False
            )
            server_info["llm_model"] = agent_model(mcp_config)

        profile = self._get_profile(mcp_config)
        if profile is not None:
            server_info["profile"] = profile.name
            server_info["authentication"] = "access-key"

        tools = []
        from django_cfg.modules.django_mcp.services.context import MCPContext

        context = MCPContext(user=user, request=request, session_key="info", config=mcp_config, profile=profile)
        for tool in tool_registry.get_all_tools(context, profile=profile):
            tools.append({
                "name": tool.name,
                "description": tool.description,
                # The profile's schema, not the class attribute: a tool whose
                # ceiling differs per profile must advertise the one that
                # applies here, or this listing contradicts the endpoint.
                "input_schema": tool.schema_for(profile) if profile else tool.input_schema,
            })

        response = JsonResponse({
            "server": server_info,
            "instructions": resolve_instructions(mcp_config, profile) or "",
            "tools": tools,
            "resources": [
                {"uri": r.uri, "name": r.name, "description": r.description}
                for r in resource_registry.visible(profile)
            ],
            "prompts": [
                {"name": p.name, "description": p.description}
                for p in prompt_registry.visible(profile)
            ],
            "total_tools": len(tools),
        })
        response["Cache-Control"] = "private, no-store"
        response["Vary"] = "X-MCP-Access-Key, Authorization"
        return response
