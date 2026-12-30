"""Password grant — email + password login.

The human login paths in this framework are email OTP, OAuth and API keys.
This adds the classic password grant for clients that hold a password (CLI
tools, service accounts with a human owner, products that manage their own
credentials).

**Off by default** (`DjangoConfig.password_login = False`, 2026-12-08, owner
rule: sign-in by an email code is mandatory and universal). While off the route
answers 404 and checks nothing. A project turns it on only by the owner's
decision.

It deliberately reuses the OTP path's machinery rather than SimpleJWT's
``TokenObtainPairView``:

* ``services/sign_in.py`` ends every way in, so the tokens and the second
  factor are the same as for OTP and OAuth.
* the user lookup excludes soft-deleted rows (see serializers/password.py).

Throttling is stricter than OTP verify, because a password is guessable in a
way a one-time code sent to a mailbox is not: 10 attempts/minute per IP (vs 20
for OTP verify) plus a per-email lockout (5 failures → 15 minutes).

**That lockout has its own cache keys** (``PasswordLoginThrottle``). It shared
OTP verify's until 2026-09-11, which meant five wrong password guesses also
locked the account owner out of OTP login — an attacker who could not guess the
password could still deny the route that did not need one. The per-IP limit is
still shared, and that one is deliberate: it counts the attacker, not the
victim.
"""

import logging

from drf_spectacular.utils import extend_schema
from rest_framework import permissions, status
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.response import Response
from rest_framework_simplejwt.views import TokenObtainPairView

from django_cfg.core.cache_outage import CacheOutageMixin
from django_cfg.core.contract import SIGN_IN_STEP
from django_cfg.modules.base import BaseCfgModule

from ..serializers.password import (
    PasswordLoginErrorSerializer,
    PasswordLoginResponseSerializer,
    PasswordLoginSerializer,
)
from ..serializers.profile import UserSerializer
from ..services.brute_force_service import PasswordLoginThrottle
from ..services.sign_in import sign_in
from ..services.sign_in_totals import CountsSignIns
from .otp import _is_ip_limited

logger = logging.getLogger(__name__)

def password_login_enabled() -> bool:
    """`DjangoConfig.password_login`; off when no config is loaded."""
    return bool(BaseCfgModule()._get_config_key("password_login", False))


# Per-IP attempt budget. Half the OTP-verify allowance — a password is a
# standing secret, an OTP is a 4-digit code that expires in minutes.
PASSWORD_LOGIN_IP_RATE = "10/m"


@extend_schema(
    request=PasswordLoginSerializer,
    responses={
        200: PasswordLoginResponseSerializer,
        401: PasswordLoginErrorSerializer,
        429: PasswordLoginErrorSerializer,
        503: PasswordLoginErrorSerializer,
    },
    tags=["cfg_accounts_auth"],
    extensions=SIGN_IN_STEP,
)
class PasswordLoginView(CountsSignIns, CacheOutageMixin, TokenObtainPairView):
    """Obtain a JWT pair with email + password.

    Returns the same envelope as OTP verify: either ``requires_2fa=True`` with
    a session id, or the token pair plus the user object. Failures are uniform
    (401 ``invalid_credentials``) whether the email is unknown, the password is
    wrong, or the account is inactive/soft-deleted — no enumeration.
    """

    sign_in_way = "password"
    permission_classes = [permissions.AllowAny]
    serializer_class = PasswordLoginSerializer
    authentication_classes = []

    def post(self, request, *args, **kwargs):
        if not password_login_enabled():  # owner rule: email-code sign-in only, unless the project turned this on
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        if _is_ip_limited(request, group="password_login_ip", rate=PASSWORD_LOGIN_IP_RATE):
            return Response(
                {"error": "Too many requests", "error_code": "rate_limited"},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        serializer = self.get_serializer(data=request.data)

        # The email is needed for the per-account lockout before credentials are
        # checked, so read it off the raw payload — a malformed one just falls
        # through to the serializer's own validation error.
        from ..models import CustomUser

        email = CustomUser.objects.clean_email(str(request.data.get("email") or ""))
        if email:
            locked, retry_after = PasswordLoginThrottle.is_locked(email)
            if locked:
                logger.warning("Password login blocked - account locked: %s", email)
                return Response(
                    {
                        "error": "Too many failed attempts. Please try again later.",
                        "error_code": "locked_out",
                        "retry_after": retry_after,
                    },
                    status=status.HTTP_429_TOO_MANY_REQUESTS,
                )

        try:
            serializer.is_valid(raise_exception=True)
        except AuthenticationFailed:
            if email:
                just_locked, _remaining = PasswordLoginThrottle.record_failure(email)
                if just_locked:
                    logger.warning("Password brute-force lockout triggered for %s", email)
            logger.warning("Failed password login for %s", email or "<no email>")
            return Response(
                {"error": "Authentication failed", "error_code": "invalid_credentials"},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        user = serializer.user

        PasswordLoginThrottle.record_success(user.email)

        # The same end as every other way in: a password bypasses no second factor.
        body = sign_in(user, request, type(self))
        person = UserSerializer(user, context={"request": request}).data if body["access"] else None
        return Response({**body, "user": person}, status=status.HTTP_200_OK)


__all__ = ["PasswordLoginView"]
