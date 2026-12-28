"""One press, a connected agent (owner decision 6, 2026-12-08): a setup code instead of a sign-in step.

A signed-in person presses the site's setup pill. The press, and only the press, asks ``POST /agent-setup/code``
for a one-time code: 10 minutes, one use, bound to that person, one live code per person. The pill copies the
usual line plus the code. The agent follows ``/agent-setup/prompt.md``: it sends the code to
``POST /agent-setup/exchange`` (in the body, never in a URL) and registers the server with the returned token
in the ``X-MCP-Access-Key`` header, without printing it.

The token is the profile's own OAuth access token with a longer life (``oauth.setup_ttl``, 90 days), with a row in
``connections.py`` that the person can end, and the same revocation as every OAuth token (sign out everywhere, regenerate the API key, deactivate the account). When it
expires the client gets the usual 401 with OAuth discovery and offers the browser sign-in. Clients that cannot
send a header (claude.ai, ChatGPT) and signed-out visitors keep the OAuth path.

The press is the consent: issuance and exchange are both written to ``MCPAuditLog``.
"""

from __future__ import annotations

import hashlib
import json
import logging
import secrets
from typing import Any, Optional

from django.core.cache import cache
from django.http import HttpResponseNotFound, JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from django_cfg.mixins import OWN_SIGN_IN
from django_cfg.core.state import get_current_config

logger = logging.getLogger(__name__)

CODE_TTL = 600
ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O, 1/I: a code read aloud or retyped survives
ISSUE_PER_HOUR = 10  # per person
EXCHANGE_PER_10_MIN = 30  # per client address: a wrong-code guesser runs out long before 32**12
_PREFIX = "django_cfg.mcp.setup."
NO_STORE = {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"}


def new_code() -> str:
    raw = "".join(secrets.choice(ALPHABET) for _ in range(12))
    return f"{raw[:4]}-{raw[4:8]}-{raw[8:]}"


def _digest(code: str) -> str:
    normal = "".join(ch for ch in str(code).upper() if ch in ALPHABET)
    return hashlib.sha256(normal.encode()).hexdigest()


def _bump(key: str, window: int) -> int:
    cache.add(key, 0, window)
    try:
        return cache.incr(key)
    except ValueError:
        cache.set(key, 1, window)
        return 1


def issue(user_pk: Any, profile_name: str, *, resource: Optional[str] = None, connection_id: str = "") -> str:
    """A new code for this person; the previous live one stops working. Raises when the cache cannot be written."""
    code = new_code()
    digest = _digest(code)
    previous = cache.get(f"{_PREFIX}user.{user_pk}")
    if previous:
        cache.delete(f"{_PREFIX}code.{previous}")
    data = {"uid": user_pk, "prof": profile_name}
    if resource:
        data["res"] = resource
    if connection_id:
        data["gid"] = connection_id
    cache.set(f"{_PREFIX}code.{digest}", data, CODE_TTL)
    cache.set(f"{_PREFIX}user.{user_pk}", digest, CODE_TTL)
    return code


def spend(code: str) -> Optional[dict]:
    """The code's binding, once; ``None`` for an unknown, expired or used code, or a cache that fails (fails closed)."""
    try:
        digest = _digest(code)
        data = cache.get(f"{_PREFIX}code.{digest}")
        if not data or not cache.add(f"{_PREFIX}spent.{digest}", 1, CODE_TTL + 5):
            return None
        cache.delete(f"{_PREFIX}code.{digest}")
        return data
    except Exception:
        logger.exception("MCP setup: code store unavailable; refusing the exchange")
        return None


def _audit(request, user_pk: Any, event: str, success: bool = True) -> None:
    try:
        from django_cfg.modules.django_mcp.models import MCPAuditLog

        MCPAuditLog.objects.create(
            session_id=f"setup:{user_pk}",
            tool_name=event,
            success=success,
            ip_address=_client_ip(request) or None,
            user_agent=(request.META.get("HTTP_USER_AGENT") or "")[:500],
        )
    except Exception:  # noqa: BLE001 - an audit row never blocks the person; the log line still records it
        logger.warning("MCP setup: audit row not written for %s (%s)", user_pk, event)
    logger.info("MCP setup: %s for user %s", event, user_pk)


def _client_ip(request) -> str:
    try:
        from django_cfg.core.edge import get_client_ip

        return get_client_ip(request) or ""
    except Exception:  # noqa: BLE001
        return request.META.get("REMOTE_ADDR") or ""


def _setup():
    """``(mcp, profile)`` of the setup page, or ``(None, None)``."""
    from django_cfg.modules.django_mcp.distribution.setup import setup_profile

    mcp = getattr(get_current_config(), "mcp", None)
    profile = setup_profile(mcp)
    return (mcp, profile) if profile is not None else (None, None)


class SetupCodeView(APIView):
    """``POST /agent-setup/code``: the signed-in person's press on the setup pill. Answers ``{code, expires_in}``."""

    # Out of every OpenAPI document whatever the project's DEFAULT_SCHEMA_CLASS: DRF drops a view whose
    # schema is None before drf-spectacular asserts its AutoSchema (check --deploy, drf_spectacular.E001).
    schema = None

    authentication_classes = OWN_SIGN_IN
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        mcp, profile = _setup()
        if profile is None:
            return Response({"error": "not_found"}, status=404, headers=NO_STORE)
        from django_cfg.modules.django_mcp.oauth import canonical_resource, strict_origin_allowed

        if canonical_resource(profile) and not strict_origin_allowed(request, profile):
            return Response({"error": "not_found"}, status=404, headers=NO_STORE)
        user = request.user
        if _bump(f"{_PREFIX}issued.{user.pk}", 3600) > ISSUE_PER_HOUR:
            return Response({"error": "rate_limited"}, status=429, headers={**NO_STORE, "Retry-After": "3600"})
        from django_cfg.modules.django_mcp import connections

        try:
            choice = connections.read_choice(request.data.get("choice") if hasattr(request.data, "get") else None)
        except ValueError as exc:
            return Response({"error": "invalid_request", "error_description": str(exc)}, status=400, headers=NO_STORE)
        try:
            row = connections.begin(profile, user, connections.GrantClient(""), choice, "setup_code")
        except connections.GrantRefused as exc:
            return Response({"error": "refused", "error_description": exc.reason}, status=403, headers=NO_STORE)
        except connections.TermsUnavailable:
            return Response({"error": "unavailable"}, status=503, headers=NO_STORE)
        try:
            code = issue(user.pk, profile.name, resource=canonical_resource(profile), connection_id=str(row.pk))
        except Exception:
            logger.exception("MCP setup: code store unavailable")
            return Response({"error": "unavailable"}, status=503, headers=NO_STORE)
        _audit(request, user.pk, "setup_code_issued")
        return Response({"code": code, "expires_in": CODE_TTL}, headers=NO_STORE)


def _account(user) -> str:
    """Which account the agent was connected as, for the agent to tell the person: the email, half hidden."""
    email = getattr(user, "email", "") or ""
    local, _, domain = email.partition("@")
    if not domain:
        return str(getattr(user, "get_username", lambda: "")())[:2] + "..."
    return f"{local[:2]}...@{domain}"


@csrf_exempt
@require_POST
def setup_exchange(request):
    """``POST /agent-setup/exchange`` ``{"code": "ABCD-EFGH-JKLM"}``: the token for the person who pressed, once."""
    from django_cfg.modules.django_mcp.oauth import IssuerNotAllowed, _active_user, issue_setup_access, issuer

    mcp, profile = _setup()
    if profile is None:
        return HttpResponseNotFound()
    try:
        origin = issuer(request, profile)
    except IssuerNotAllowed:
        return HttpResponseNotFound()
    if _bump(f"{_PREFIX}exchange.{hashlib.sha256(_client_ip(request).encode()).hexdigest()[:24]}", 600) > EXCHANGE_PER_10_MIN:
        return JsonResponse({"error": "rate_limited"}, status=429, headers={**NO_STORE, "Retry-After": "600"})
    try:
        body = json.loads(request.body or b"{}")
    except ValueError:
        body = {}
    code = body.get("code") if isinstance(body, dict) else None
    data = spend(code) if isinstance(code, str) and len(code) <= 32 else None
    if data is None:
        return JsonResponse({"error": "invalid_code", "error_description": "The code is unknown, used or expired. Press the button on the site again."}, status=400, headers=NO_STORE)
    selected = mcp.profiles.get(data.get("prof"))
    from django_cfg.modules.django_mcp.oauth import canonical_resource

    resource = canonical_resource(profile)
    # A site-bound code is issued for exactly the setup pill's profile, not
    # whichever profile name a caller supplies. Legacy code behavior remains.
    if resource and (
        selected is not profile or data.get("res") != resource
        or not resource.startswith(origin + "/")
    ):
        return JsonResponse({"error": "invalid_code"}, status=400, headers=NO_STORE)
    profile = selected or profile
    user = _active_user(data.get("uid"))
    if user is None or not profile.oauth:
        return JsonResponse({"error": "invalid_code"}, status=400, headers=NO_STORE)
    from django_cfg.modules.django_mcp import connections

    row = connections.start(data.get("gid"), profile, user, client_name=request.META.get("HTTP_USER_AGENT") or "")
    if row is None:
        return JsonResponse({"error": "invalid_code"}, status=400, headers=NO_STORE)
    token, ttl = issue_setup_access(profile, user.pk, row)
    _audit(request, user.pk, "setup_code_exchanged")
    return JsonResponse(
        {
            "access_token": token,
            "header": "X-MCP-Access-Key",
            "endpoint": resource or f"{origin}/{profile.path.strip('/')}/",
            "expires_in": ttl,
            "account": _account(user),
        },
        headers=NO_STORE,
    )
