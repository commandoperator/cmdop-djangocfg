"""``GET /cfg/visitor/``: the public part of ``request.geo``, for the page itself.

The browser must ask: a request from the page's own server comes from our host, not from the visitor. No sign-in and no
credentials are read, so a stale token cannot turn the answer into a 401. Nothing is stored or logged, and no cache may
keep the answer: it belongs to one visitor.
"""

from __future__ import annotations

from drf_spectacular.utils import extend_schema
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from django_cfg.core.cache_outage import is_cache_outage
from django_cfg.core.edge import get_visitor_ip
from django_cfg.modules.django_visitor_geo import get_geo

from .serializers import VisitorPlaceSerializer


class VisitorThrottle(SimpleRateThrottle):
    """A page asks once; this stops somebody who asks all day. Without a cache the answer is still given."""

    scope = "cfg_visitor"
    rate = "60/min"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": get_visitor_ip(request) or "unknown"}

    def allow_request(self, request, view):
        try:
            return super().allow_request(request, view)
        except Exception as exc:
            if is_cache_outage(exc):
                return True
            raise


class VisitorView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [VisitorThrottle]

    @extend_schema(
        operation_id="cfg_visitor_retrieve",
        tags=["cfg_visitor"],
        summary="Where the visitor is",
        description=(
            "The place of whoever sends the request, from their network address. Ask from the browser. "
            "What the project's `visitor_geo.level` does not allow, or nobody knows, is empty; it is never guessed."
        ),
        responses=VisitorPlaceSerializer,
    )
    def get(self, request) -> Response:
        return Response(VisitorPlaceSerializer(get_geo(request)).data)

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "private, no-store"
        return response
