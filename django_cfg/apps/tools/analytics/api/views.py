"""The ingest endpoint. POST -> validate -> INSERT -> 202.

Two bugs in django_monitor's ingest that are deliberately NOT repeated here:

1. It sets ``authentication_classes = []``, which makes ``request.user`` always
   AnonymousUser — rendering its own user_id capture dead code. Monitor
   structurally cannot attribute an event to a logged-in user. We keep
   ``AllowAny`` (anonymous traffic must be collected) but leave authentication
   ENABLED, so request.user resolves whenever a session cookie is present.
   **User attribution is the entire differentiator; giving it up is not an option.**

2. Its docstring advertised a 50-event cap while the serializer enforced 25 —
   and the docstring is what @extend_schema ships into the OpenAPI schema and the
   generated TS client. The limit here is interpolated from the serializer.
"""

from __future__ import annotations

import logging

from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import ParseError
from rest_framework.parsers import JSONParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from django_cfg.modules.django_monitor import limits
from django_cfg.modules.django_visitor_geo.geo import get_geo

from ..models import DropReason
from ..services import claimed_domain, get_analytics_config, ingest_batch, resolve_site, useragent
from ..services.drops import record_drop, site_state
from .serializers import (
    MAX_BATCH_SIZE,
    AnalyticsBatchSerializer,
    AnalyticsIngestResponseSerializer,
)

logger = logging.getLogger("django_cfg.analytics")

#: Requests a minute of one address and of all; a page sends a few.
REQUESTS_PER_MIN = 120
ALL_REQUESTS_PER_MIN = 6000


class PlainTextJSONParser(JSONParser):
    """Parse a JSON body that arrives labelled text/plain.

    navigator.sendBeacon with an application/json Blob triggers a CORS preflight,
    which on page unload usually cannot complete — so the POST is never sent,
    while sendBeacon still returns true. Silent data loss, and the worst possible
    failure mode for analytics.

    text/plain IS CORS-safelisted, so a beacon sent as a raw string is delivered
    with no preflight. The body is still JSON; only the label differs — hence
    subclassing JSONParser and swapping the media type.

    Scoped to THIS view. It does not touch the global DEFAULT_PARSER_CLASSES
    (JSONParser-only, deliberately), so the OpenAPI schema and the generated
    clients stay clean.
    """

    media_type = "text/plain"


def _client_ip(request) -> str:
    """Client address as resolved by the edge rules (core/edge.py). Used solely as hash input for the visitor id and
    never stored. Before 2.4.x it was X-Forwarded-For[0], which behind Traefik was the Cloudflare edge."""
    from django_cfg.core.edge import get_visitor_ip

    return get_visitor_ip(request)


def _resolve_user_id(request, token: str) -> int | None:
    """The authenticated user's id, or None.

    Cookie/session auth resolves through DRF as usual. A SPA that signs in with a
    bearer token has no cookie, and `sendBeacon` cannot set an Authorization
    header, so the SDK may carry the access token in the body instead. It is
    verified here by the same class that guards the API (signature, expiry,
    is_active and the sign-out cutoff) and is never stored; any failure means an
    anonymous hit, never an error.
    """
    if request.user.is_authenticated:
        return request.user.id
    if not token:
        return None
    try:
        from django_cfg.middleware.authentication import JWTAuthenticationWithLastLogin

        backend = JWTAuthenticationWithLastLogin()
        user = backend.get_user(backend.get_validated_token(token.encode()))
        return user.id if user is not None and user.is_active else None
    except Exception:
        return None


class CollectView(APIView):
    """Accept a batch of analytics events."""

    permission_classes = [AllowAny]
    # authentication_classes is intentionally NOT overridden. See module docstring.

    # Additive: JSON as normal, plus beacon-compatible text/plain.
    parser_classes = [JSONParser, PlainTextJSONParser]

    @extend_schema(
        operation_id="analytics_collect",
        request=AnalyticsBatchSerializer,
        responses={202: AnalyticsIngestResponseSerializer},
        summary="Collect analytics events",
        description=(
            f"Accepts up to {MAX_BATCH_SIZE} events per request. Always returns "
            "202 — a rejected event must never surface as a client-side error, "
            "and telling a bot it was filtered only teaches its author to adjust."
        ),
    )
    def post(self, request):
        # Before anything is parsed or stored. Private addresses are a proxy that hides the visitors: only the common limit.
        ip, silent = _client_ip(request), Response({"accepted": 0}, status=status.HTTP_202_ACCEPTED)
        declared = request.META.get("CONTENT_LENGTH") or ""
        if declared.isdigit() and int(declared) > limits.MAX_BODY_BYTES:
            return silent
        if limits.is_public_address(ip) and not limits.within("analytics", ip, 1, REQUESTS_PER_MIN):
            return silent
        if not limits.within("analytics", "all", 1, ALL_REQUESTS_PER_MIN):
            return silent

        user_agent = request.META.get("HTTP_USER_AGENT", "")
        origin = request.META.get("HTTP_ORIGIN", "") or request.META.get("HTTP_REFERER", "")

        def dropped(reason: DropReason, domain: str = "", known_site: bool = False) -> Response:
            # Every drop is counted and named for the operator (services/drops.py);
            # the caller still sees 202 with nothing accepted.
            record_drop(reason, domain=domain, user_agent=user_agent, origin=origin, known_site=known_site)
            return Response({"accepted": 0}, status=status.HTTP_202_ACCEPTED)

        try:
            body = request.data
        except ParseError:
            # A body that is not JSON at all. DRF raised here and answered 400 before
            # this was caught, against the always-202 rule (2026-12-17).
            body = None
        serializer = AnalyticsBatchSerializer(data=body)
        if body is None or not serializer.is_valid():
            # Malformed payloads are dropped, not surfaced. A 400 here would put
            # a red error in the console of every page that embeds the SDK.
            logger.debug("Analytics: invalid payload: %s", serializer.errors if body is not None else "not JSON")
            try:
                domain = claimed_domain(request)
            except Exception:  # noqa: BLE001 - naming the drop must not raise
                domain = ""
            return dropped(DropReason.INVALID_PAYLOAD, domain, site_state(domain) is not None)

        data = serializer.validated_data

        # The `site` in the body is a HINT, not the truth: anyone can POST
        # {"site": "yourdomain.com"} from anywhere. Origin/Referer are forbidden
        # headers — page JavaScript cannot forge them — so when present they win.
        # The domain must still be in security_domains to resolve at all.
        domain = claimed_domain(request, fallback=data["site"])

        # Auto-provisions the site when its domain is already trusted, so
        # analytics works out of the box instead of silently discarding
        # everything until someone creates a row by hand.
        site = resolve_site(domain)
        if site is None:
            if site_state(domain) == "inactive":
                return dropped(DropReason.INACTIVE_SITE, domain, True)
            return dropped(DropReason.UNKNOWN_SITE, domain)

        # ingest_batch drops bots too; checked here so the drop has a name.
        if useragent.looks_like_bot(user_agent):
            return dropped(DropReason.BOT, site.domain, True)

        config = get_analytics_config()
        user_id = _resolve_user_id(request, data.get("auth", "")) if config.store_user_id else None

        try:
            written = ingest_batch(
                site=site,
                events=data["events"],
                ip=_client_ip(request),
                user_agent=user_agent,
                # Resolves because authentication stays enabled. This is the line
                # django_monitor cannot have.
                user_id=user_id,
                fast_commit=config.fast_commit,
                session_timeout_minutes=config.session_timeout_minutes,
                salt_rotation_days=config.salt_rotation_days,
                country=get_geo(request).country,
            )
        except Exception:
            # Analytics must never take down the page it is measuring.
            logger.exception("Analytics ingest failed")
            return dropped(DropReason.ERROR, site.domain, True)

        return Response({"accepted": written}, status=status.HTTP_202_ACCEPTED)


__all__ = ["CollectView"]
