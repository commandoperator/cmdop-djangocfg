"""MCP Agent Chat Views."""

import json
import logging
from rest_framework import generics
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework import status
from django.contrib.auth.models import AnonymousUser
from django.http import StreamingHttpResponse
from django.views import View
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect

from django_cfg.modules.django_mcp.agent_model import agent_model
from django_cfg.modules.django_mcp.agents.services.agent_service import agent_service
from django_cfg.modules.django_mcp.agents.runner import AgentContext, agent_runner
from django_cfg.modules.django_mcp.handlers.tools import tool_registry
from django_cfg.modules.django_mcp.agents.api.serializers import (
    AgentChatRequestSerializer,
    AgentChatResponseSerializer,
)
from django_cfg.modules.django_mcp.chat.store import RedisMCPChatStore

logger = logging.getLogger(__name__)


class MCPAgentChatView(generics.GenericAPIView):
    """
    Chat endpoint for MCP agents.

    POST /cfg/mcp/agent/
    {
        "message": "How many users are there?",
        "model": "vendor/model",         # optional, overrides default
        "session_id": "abc123"           # optional
    }
    """
    serializer_class = AgentChatRequestSerializer
    permission_classes = [AllowAny]

    def get_authenticate_key(self, request):
        """Extract MCP access key from request."""
        from django_cfg.modules.django_mcp.auth import presented_credential

        return presented_credential(request) or ""

    def authenticate(self, request):
        """Check X-MCP-Access-Key header."""
        try:
            from django_cfg.core.state import get_current_config
            config = get_current_config()
            mcp_config = config.mcp if config and config.mcp else None
            if not mcp_config:
                return None

            from django_cfg.modules.django_mcp.auth import authenticate

            profiles = getattr(mcp_config, "profiles", None) or {}
            from django_cfg.modules.django_mcp.__cfg__ import root_profile

            credentials = root_profile(mcp_config)
            if profiles and credentials is None or getattr(credentials, "restricted_reads", False):
                return None
            return authenticate(self.get_authenticate_key(request), credentials or mcp_config, config=mcp_config)
        except Exception as e:
            logger.warning(f"MCP agent auth error: {e}")
        return None

    def post(self, request, *args, **kwargs):
        user = self.authenticate(request)
        if not user:
            return Response(
                {"error": "Invalid or missing X-MCP-Access-Key"},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        from django_cfg.core.state import get_current_config
        config = get_current_config()
        mcp_config = config.mcp if config and config.mcp else None

        result = agent_service.run_agent(
            message=serializer.validated_data["message"],
            session_id=serializer.validated_data.get("session_id", "agent-session"),
            model=serializer.validated_data.get("model") or None,
            mcp_config=mcp_config,
            user=user,
            request=request,
        )

        return Response(result)


def may_use_operator_agent(request) -> bool:
    """The agent has the operator's tools, so it takes what the admin takes: a superuser, and the second factor if it is required."""
    from django_cfg.core.admin_access import get_admin_access

    user = request.user
    if not (user.is_authenticated and user.is_active and user.is_superuser):
        return False
    access = get_admin_access()
    if not (access.enabled and access.require_staff_mfa):
        return True
    from django_cfg.apps.system.totp.services import TwoFactorSessionService

    return bool(TwoFactorSessionService.is_admin_verified(request))


@method_decorator(csrf_protect, name="dispatch")
class MCPAgentHistoryView(View):
    """GET /cfg/mcp/agent/history/?session_id=... — returns chat history for the current user."""

    def get(self, request, *args, **kwargs):
        from django.http import JsonResponse
        if not may_use_operator_agent(request):
            return JsonResponse({"error": "Operators only"}, status=403 if request.user.is_authenticated else 401)
        session_id = request.GET.get("session_id") or "agent-session"
        store = RedisMCPChatStore(user_id=request.user.pk, session_id=session_id)
        return JsonResponse({"messages": store.get_history()})


def _sse_line(event_dict: dict) -> str:
    event_type = event_dict.get("event", "message")
    data = json.dumps({k: v for k, v in event_dict.items() if k != "event"})
    return f"event: {event_type}\ndata: {data}\n\n"


@method_decorator(csrf_protect, name="dispatch")
class MCPAgentStreamView(View):
    """
    SSE streaming endpoint for MCP agent chat.

    POST /cfg/mcp/agent/stream/
    Body: {"message": "...", "session_id": "..."}

    Requires the Django session of an active superuser, with the second factor where the admin requires it.
    Returns the response through SSE events: text, error, done.
    """

    def post(self, request, *args, **kwargs):
        if not may_use_operator_agent(request):
            return StreamingHttpResponse(
                (_sse_line({"event": "error", "message": "Operators only"}) +
                 _sse_line({"event": "done"})),
                content_type="text/event-stream",
                status=403 if request.user.is_authenticated else 401,
            )

        try:
            body = json.loads(request.body)
        except (json.JSONDecodeError, ValueError):
            return StreamingHttpResponse(
                (_sse_line({"event": "error", "message": "Invalid JSON body"}) +
                 _sse_line({"event": "done"})),
                content_type="text/event-stream",
                status=400,
            )

        message = (body.get("message") or "").strip()
        if not message:
            return StreamingHttpResponse(
                (_sse_line({"event": "error", "message": "message is required"}) +
                 _sse_line({"event": "done"})),
                content_type="text/event-stream",
                status=400,
            )

        session_id = body.get("session_id") or "agent-session"

        from django_cfg.core.state import get_current_config
        config = get_current_config()
        mcp_config = config.mcp if config and config.mcp else None

        # The project's model: whoever pays chooses it, not the request.
        model = agent_model(mcp_config)

        store = RedisMCPChatStore(user_id=request.user.pk, session_id=session_id)
        history = store.get_history()

        tools = {tool.name: tool for tool in tool_registry.get_all_tools(None)}
        context = AgentContext(
            tools=tools,
            session_key=session_id,
            config=mcp_config,
            user=request.user,
            request=request,
        )

        for entry in history:
            context.add_message(entry["role"], entry["content"])

        def event_stream():
            # Keep the SSE wire contract for the existing admin UI, but use one
            # synchronous agent run. OpenRouter's streaming response currently
            # completes without text deltas, which otherwise causes a duplicate
            # provider request through the fallback path.
            try:
                assistant_reply = agent_runner.run(message, context, model=model)
            except Exception:
                logger.exception("MCP agent run failed")
                assistant_reply = ""
                yield _sse_line(
                    {
                        "event": "error",
                        "message": "The agent could not generate a response. Please try again.",
                    }
                )

            if assistant_reply:
                yield _sse_line({"event": "text", "content": assistant_reply})
            else:
                yield _sse_line(
                    {
                        "event": "error",
                        "message": "The agent returned an empty response. Please try again.",
                    }
                )
            yield _sse_line({"event": "done"})
            store.append_message("user", message)
            if assistant_reply:
                store.append_message("assistant", assistant_reply)

        response = StreamingHttpResponse(event_stream(), content_type="text/event-stream")
        response["Cache-Control"] = "no-cache"
        response["X-Accel-Buffering"] = "no"
        return response
