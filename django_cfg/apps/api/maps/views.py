"""``GET /cfg/maps/apple/token/``: a short-lived MapKit JS token for the calling page's origin.

Public by design: a map on an anonymous page needs one. The token is bound to the origin (Apple checks the page it
runs on), so a copied token is useless elsewhere. No cookies are read; CORS answers the one allowed origin.
"""

from __future__ import annotations

from django.http import HttpRequest, JsonResponse
from django.utils.decorators import method_decorator
from django.views import View
from django.views.decorators.cache import never_cache
from django_ratelimit.decorators import ratelimit

from .tokens import KeyUnavailable, get_apple_maps_config, request_origin, sign_token


@method_decorator(never_cache, name="dispatch")
@method_decorator(ratelimit(key="ip", rate="60/m", block=False), name="get")
class AppleMapsTokenView(View):
    http_method_names = ["get", "options"]

    def get(self, request: HttpRequest) -> JsonResponse:
        config = get_apple_maps_config()
        if config is None:
            return JsonResponse({"error": "not_configured"}, status=404)
        if getattr(request, "limited", False):
            return JsonResponse({"error": "rate_limited"}, status=429)
        origin = request_origin(request.headers.get("Origin", ""), request.headers.get("Referer", ""))
        if origin is None or origin not in config.allowed_origins:
            return JsonResponse({"error": "origin_not_allowed"}, status=403)
        try:
            token, expires = sign_token(config, origin)
        except KeyUnavailable:
            # The reason (missing, unreadable, not a key) is in `manage.py check` (django_cfg.W064), not here.
            return self._cors(JsonResponse({"error": "key_unavailable"}, status=503), origin)
        return self._cors(JsonResponse({"token": token, "expires_at": expires}), origin)

    def options(self, request: HttpRequest, *args, **kwargs) -> JsonResponse:
        config = get_apple_maps_config()
        origin = request_origin(request.headers.get("Origin", ""), "")
        response = JsonResponse({}, status=204 if config else 404)
        if config is not None and origin in config.allowed_origins:
            self._cors(response, origin)
            response["Access-Control-Allow-Methods"] = "GET"
            response["Access-Control-Allow-Headers"] = "Accept"
        return response

    @staticmethod
    def _cors(response: JsonResponse, origin: str) -> JsonResponse:
        response["Access-Control-Allow-Origin"] = origin
        response["Vary"] = "Origin"
        return response
