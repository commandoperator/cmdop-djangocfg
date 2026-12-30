"""Same-origin JSON transport for the optional Google Identity Services prompt."""

import logging
import secrets
from dataclasses import asdict

from django.db import transaction
from django.utils.cache import patch_cache_control
from django.utils.decorators import method_decorator
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.parsers import JSONParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from django_cfg.core.cache_outage import rate_limited
from django_cfg.core.contract import SIGN_IN_STEP
from django_cfg.core.exceptions import ConfigurationError
from django_cfg.core.site import site_for

from ..serializers.oauth import OAuthErrorSerializer, OAuthTokenResponseSerializer
from ..services.oauth import OAuthError, OAuthErrorCode, finalize_login
from ..services.oauth.one_tap import OneTapContext
from ..services.sign_in_totals import CountsSignIns
from .oauth import error_response

logger = logging.getLogger(__name__)
COOKIE_PREFIX = "__Host-cfg-ot-"
ERRORS = dict.fromkeys((400, 403, 404, 429, 502), OAuthErrorSerializer)


class GoogleOneTapChallengeSerializer(serializers.Serializer):
    attempt_id = serializers.CharField()
    client_id = serializers.CharField()
    nonce = serializers.CharField()
    expires_in = serializers.IntegerField()


class GoogleOneTapExchangeSerializer(serializers.Serializer):
    attempt_id = serializers.RegexField(r"\A[A-Za-z0-9_-]{43}\Z", trim_whitespace=False)
    credential = serializers.CharField(max_length=16384, trim_whitespace=False, write_only=True)


@method_decorator(transaction.non_atomic_requests, name="dispatch")
class OneTapView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    parser_classes = [JSONParser]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        patch_cache_control(response, private=True, no_store=True)
        return response

    def handle_exception(self, exc):
        if isinstance(exc, OAuthError):
            return error_response(exc.code, exc.description)
        if isinstance(exc, ConfigurationError):
            return error_response(OAuthErrorCode.ORIGIN_NOT_ALLOWED)
        if hasattr(exc, "status_code"):
            return super().handle_exception(exc)
        logger.error("Google One Tap failed (%s)", type(exc).__name__)
        return error_response(OAuthErrorCode.SERVER_ERROR)

    def context(self, request, binding):
        if getattr(request, "limited", False):
            raise OAuthError(OAuthErrorCode.RATE_LIMITED)
        # Anonymous DRF views have no session CSRF check. Require an exact
        # secure origin plus a non-simple header on BOTH posts, even behind CORS.
        origin = request.headers.get("Origin")
        if (
            not request.is_secure()
            or origin != f"https://{request.get_host()}"
            or request.headers.get("X-CFG-One-Tap") != "1"
            or request.headers.get("Sec-Fetch-Site", "same-origin") != "same-origin"
        ):
            raise OAuthError(OAuthErrorCode.ORIGIN_NOT_ALLOWED)
        site = site_for(request)
        if origin not in site.origins:
            raise OAuthError(OAuthErrorCode.ORIGIN_NOT_ALLOWED)
        if not binding:
            raise OAuthError(OAuthErrorCode.INVALID_STATE)
        return OneTapContext(binding, origin, site.key)


class GoogleOneTapChallengeView(OneTapView):
    @extend_schema(tags=["cfg_accounts_oauth"], request=None,
                   responses={200: GoogleOneTapChallengeSerializer, **ERRORS}, extensions=SIGN_IN_STEP)
    @method_decorator(rate_limited(key="ip", rate="20/m", on_outage=False))
    def post(self, request):
        binding = secrets.token_urlsafe(32)
        challenge = self.context(request, binding).start()
        response = Response(asdict(challenge))
        response.set_cookie(
            COOKIE_PREFIX + challenge.attempt_id, binding, max_age=challenge.expires_in,
            secure=True, httponly=True, samesite="Strict", path="/",
        )
        return response


class GoogleOneTapExchangeView(CountsSignIns, OneTapView):
    sign_in_way = "google"

    @extend_schema(tags=["cfg_accounts_oauth"], request=GoogleOneTapExchangeSerializer,
                   responses={200: OAuthTokenResponseSerializer, **ERRORS}, extensions=SIGN_IN_STEP)
    @method_decorator(rate_limited(key="ip", rate="10/m", on_outage=False))
    def post(self, request):
        length = request.META.get("CONTENT_LENGTH") or ""
        if not length.isdecimal() or len(length) > 6 or int(length) > 20480:
            raise OAuthError(OAuthErrorCode.INVALID_STATE)
        serializer = GoogleOneTapExchangeSerializer(data=request.data)
        if not serializer.is_valid():
            raise OAuthError(OAuthErrorCode.INVALID_STATE)
        data = serializer.validated_data
        cookie = COOKIE_PREFIX + data["attempt_id"]
        context = self.context(request, request.COOKIES.get(cookie))
        result = context.exchange(**data)
        response = Response(finalize_login(request, result, sender=type(self)))
        response.delete_cookie(cookie, path="/", samesite="Strict")
        return response
