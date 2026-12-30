import logging
import traceback

from django.contrib.auth import get_user_model
from django_ratelimit.core import is_ratelimited
from drf_spectacular.utils import extend_schema
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from django_cfg.core.cache_outage import CacheOutageMixin, is_cache_outage
from django_cfg.core.contract import SIGN_IN_STEP
from django_cfg.core.edge import get_client_ip
from django_cfg.core.site import site_for

from ..serializers.otp import (
    ConsentPolicySerializer,
    OTPErrorResponseSerializer,
    OTPRequestResponseSerializer,
    OTPRequestSerializer,
    OTPVerifyResponseSerializer,
    OTPVerifySerializer,
)
from ..serializers.profile import UserSerializer
from ..services import OTPService
from ..services.otp_service import OTPRequestResult
from ..services.otp_service.types import ConsentCapture
from ..models.sign_in_count import SignInStep
from ..services.sign_in import sign_in
from ..services.sign_in_totals import CountsSignIns, count

logger = logging.getLogger(__name__)


def _is_ip_limited(request, group: str, rate: str) -> bool:
    """Check IP-based rate limit using django-ratelimit's core function."""
    return is_ratelimited(request, group=group, key='ip', rate=rate, increment=True)


def _consent_jurisdiction_hint(request) -> str:
    """The visitor's ISO-2 country from `request.geo` (Cloudflare's CF-IPCountry, believed only through the trusted
    edge, core/edge.py), or '' when unknown. A client reaching the origin directly cannot pick its jurisdiction."""
    from django_cfg.modules.django_visitor_geo import get_geo

    return get_geo(request).country


# Jurisdictions where a pre-ticked marketing checkbox is not valid consent
# (GDPR/EEA + UK GDPR + Swiss nDSG, conservatively). Single source of truth
# for the checkbox default — the SAME CF-IPCountry signal is stored as the
# consent evidence's jurisdiction_hint, so decision and evidence can't drift.
EXPLICIT_CONSENT_COUNTRIES = frozenset({
    # EU 27
    "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR",
    "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK",
    "SI", "ES", "SE",
    # EEA
    "IS", "LI", "NO",
    # UK + CH
    "GB", "CH",
})




class OTPViewSet(CountsSignIns, CacheOutageMixin, viewsets.GenericViewSet):
    """OTP authentication ViewSet with nested router support."""

    sign_in_way = "code"

    permission_classes = [permissions.AllowAny]
    serializer_class = OTPRequestSerializer  # Default serializer for the viewset

    @property
    def counts_as(self):
        return SignInStep.ASKED if self.action == "request_otp" else None

    def get_serializer_class(self):  # type: ignore[override]
        """Return the appropriate serializer class based on the action."""
        if self.action == 'request_otp':
            return OTPRequestSerializer
        elif self.action == 'verify_otp':
            return OTPVerifySerializer
        return super().get_serializer_class()

    @extend_schema(
        request=OTPRequestSerializer,
        responses={
            200: OTPRequestResponseSerializer,
            400: OTPErrorResponseSerializer,
            429: OTPErrorResponseSerializer,
            500: OTPErrorResponseSerializer,
            503: OTPErrorResponseSerializer,
        },
        tags=["cfg_accounts_otp"],
        extensions=SIGN_IN_STEP,
    )
    @action(detail=False, methods=["post"], url_path="request", url_name="request")
    def request_otp(self, request):
        """Request OTP code to email."""
        if _is_ip_limited(request, group='otp_request_ip', rate='10/m'):
            return Response(
                {"error": "Too many requests", "error_code": "rate_limited"},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        serializer = OTPRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        identifier: str = serializer.validated_data["identifier"]  # type: ignore[index]
        source_url: str | None = serializer.validated_data.get("source_url")  # type: ignore[union-attr]
        consent = ConsentCapture(
            marketing_consent=serializer.validated_data.get("marketing_consent"),  # type: ignore[union-attr]
            disclosure_version=serializer.validated_data.get("consent_disclosure_version") or "",  # type: ignore[union-attr]
            jurisdiction_hint=_consent_jurisdiction_hint(request),
        )

        accept_language = request.META.get('HTTP_ACCEPT_LANGUAGE', '') or ''
        site = site_for(request)
        logger.debug(f"Starting OTP request for: {identifier}, source: {source_url}, site: {site.key}")

        try:
            result: OTPRequestResult = OTPService.request_otp(  # type: ignore[assignment]
                identifier, source_url, accept_language=accept_language, consent=consent,
                site_key=site.key, ip_address=get_client_ip(request),
                existing_only=serializer.validated_data["existing_only"],  # type: ignore[index]
            )
        except Exception as e:
            if is_cache_outage(e):
                raise
            logger.error(f"OTP request failed with exception: {str(e)}")
            logger.error(f"Full traceback: {traceback.format_exc()}")
            return Response(
                {"error": "Internal server error during OTP request", "error_code": "internal_error"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        if result.success:
            payload = {
                "message": "OTP sent to your email address",
                "resend_in": result.resend_in,
                "expires_in": result.expires_in,
                "code_length": result.code_length,
            }

            # Webmail deep-link (best-effort, never blocks login). Lets the
            # frontend show an "Open Gmail / Mail.ru / …" button that jumps
            # straight to a search for our login email.
            try:
                from ..services import WebmailService

                link = WebmailService.resolve(identifier, site=site)
                if link is not None:
                    payload["webmail"] = link.model_dump(mode="json")
            except Exception as e:  # pragma: no cover - defensive
                logger.warning(f"Webmail link resolution failed for {identifier}: {e}")

            return Response(payload, status=status.HTTP_200_OK)

        if result.error_code == "invalid_email":
            logger.warning(f"Invalid identifier provided: {identifier}")
            return Response(
                {"error": "Invalid identifier format", "error_code": "invalid_identifier"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        elif result.error_code == "user_creation_failed":
            logger.error(f"User creation failed for identifier: {identifier}")
            logger.error(f"Full traceback for user creation failure: {traceback.format_exc()}")
            return Response(
                {"error": "Failed to create user account", "error_code": "user_creation_failed"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        elif result.error_code == "cooldown":
            return Response(
                {
                    "error": "Please wait before requesting another code",
                    "error_code": "cooldown",
                    "retry_after": result.retry_after,
                },
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )
        elif result.error_code in ("hourly_limit", "daily_limit"):
            return Response(
                {
                    "error": "Too many OTP requests. Please try again later.",
                    "error_code": result.error_code,
                    "retry_after": result.retry_after,
                },
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )
        else:
            logger.error(f"Unknown error code: {result.error_code} for identifier: {identifier}")
            return Response(
                {"error": "Failed to send OTP", "error_code": "internal_error"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @extend_schema(
        responses={200: ConsentPolicySerializer},
        tags=["cfg_accounts_otp"],
    )
    @action(detail=False, methods=["get"], url_path="consent-policy", url_name="consent-policy")
    def consent_policy(self, request):
        """
        Marketing-consent checkbox policy for the caller's jurisdiction.

        Derived from the edge-provided CF-IPCountry — the same signal stored
        as consent evidence at request time. Unknown country fails safe to
        "unchecked".
        """
        country = _consent_jurisdiction_hint(request)
        default = (
            "unchecked"
            if not country or country in EXPLICIT_CONSENT_COUNTRIES
            else "checked"
        )
        return Response(
            {"country": country, "marketing_consent_default": default},
            status=status.HTTP_200_OK,
        )

    @extend_schema(
        request=OTPVerifySerializer,
        responses={
            200: OTPVerifyResponseSerializer,
            401: OTPErrorResponseSerializer,
            429: OTPErrorResponseSerializer,
            503: OTPErrorResponseSerializer,
        },
        tags=["cfg_accounts_otp"],
        extensions=SIGN_IN_STEP,
    )
    @action(detail=False, methods=["post"], url_path="verify", url_name="verify")
    def verify_otp(self, request):
        """
        Verify OTP code and return JWT tokens or 2FA session.

        If user has 2FA enabled:
        - Returns requires_2fa=True with session_id
        - Client must complete 2FA verification at /cfg/totp/verify/

        If the project requires 2FA and the user has none:
        - Returns requires_2fa_setup=True with setup_session_id
        - Client must set it up at /cfg/totp/setup/required/

        Otherwise:
        - Returns JWT tokens and user data directly
        """
        if _is_ip_limited(request, group='otp_verify_ip', rate='20/m'):
            return Response({"error": "Too many requests"}, status=status.HTTP_429_TOO_MANY_REQUESTS)

        serializer = OTPVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        identifier: str = serializer.validated_data["identifier"]  # type: ignore[index]
        otp: str = serializer.validated_data["otp"]  # type: ignore[index]
        source_url: str | None = serializer.validated_data.get("source_url")  # type: ignore[union-attr]

        ip_address = request.META.get('REMOTE_ADDR', 'Unknown')
        user = OTPService.verify_otp(
            identifier,
            otp,
            source_url,
            ip_address=ip_address,
            # The welcome letter is sent from the verification signal, which
            # carries no request — so this is the last point where the reader's
            # own browser can still state its language.
            accept_language=request.META.get('HTTP_ACCEPT_LANGUAGE', '') or '',
        )

        if user:
            if user.just_registered:
                count(SignInStep.ACCOUNT_MADE, self.sign_in_way, request=request)
            body = sign_in(user, request, type(self))
            person = UserSerializer(user, context={"request": request}).data if body["access"] else None
            return Response({**body, "user": person, "is_new_user": user.just_registered}, status=status.HTTP_200_OK)
        else:
            # Log the failure reason internally — response is always uniform (anti-enumeration)
            try:
                UserModel = get_user_model()
                UserModel.objects.filter(email__iexact=identifier).first()
                logger.warning(f"Invalid or expired OTP for identifier: {identifier}")
            except Exception:
                logger.warning(f"OTP verify attempt for deleted/non-existent user: {identifier}")

            # Too many wrong codes lock the address. Saying so tells nothing about the account: failures are counted
            # for any address, registered or not. Without it every later code, the right one too, came back as a
            # plain "Authentication failed" for the whole lockout.
            from ..services.brute_force_service import CodeGuessLimit, OTPVerifyThrottle

            cleaned = get_user_model().objects.clean_email(identifier) or identifier
            locked, retry_after = OTPVerifyThrottle.is_locked(cleaned)
            paused, until_tomorrow = CodeGuessLimit.used_up(cleaned)
            locked, retry_after = locked or paused, max(retry_after, until_tomorrow)
            if locked:
                response = Response(
                    {
                        "error": "Too many attempts",
                        "error_code": "otp_locked",
                        "retry_after": retry_after,
                    },
                    status=status.HTTP_429_TOO_MANY_REQUESTS,
                )
                response["Retry-After"] = str(retry_after)
                return response

            # Wrong, expired, used, or no such account: one answer for all.
            return Response(
                {"error": "Authentication failed", "error_code": "invalid_otp"},
                status=status.HTTP_401_UNAUTHORIZED,
            )
