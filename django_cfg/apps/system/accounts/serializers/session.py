"""Renewal and sign-out of an interactive session, on top of SimpleJWT.

Without the two settings of ``JWTConfig`` (``refresh_rotation_days``, ``refresh_reuse_grace_seconds``) this is stock
SimpleJWT rotation plus the account's session cutoff.
"""
import logging
import time
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import connection, transaction
from django.utils import timezone
from drf_spectacular.utils import extend_schema_serializer
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.serializers import TokenBlacklistSerializer, TokenRefreshSerializer
from rest_framework_simplejwt.settings import api_settings
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.utils import datetime_from_epoch

logger = logging.getLogger(__name__)


class _SignedRefreshToken(RefreshToken):
    """Signature, expiry and type are checked; whether it was refused is the caller's question."""

    def check_blacklist(self) -> None:
        return None


def _option(name: str) -> int:
    return int((getattr(settings, "DJANGO_CFG_REFRESH", None) or {}).get(name) or 0)


def _grace() -> timedelta | None:
    """How long a swapped token still answers. None: off, or a swapped token is not refused in the first place."""
    seconds = _option("REUSE_GRACE_SECONDS")
    refuses = api_settings.ROTATE_REFRESH_TOKENS and api_settings.BLACKLIST_AFTER_ROTATION and hasattr(RefreshToken, "blacklist")
    return timedelta(seconds=seconds) if seconds and refuses else None


def _locked_user(token):
    """The account row, held until the transaction ends: a renewal, a sign-out and a cutoff go one after another."""
    user_id = token.get(api_settings.USER_ID_CLAIM)
    if user_id is None:
        return None
    users = get_user_model().objects
    users = users.select_for_update(no_key=True) if connection.features.has_select_for_no_key_update else users.select_for_update()
    return users.filter(**{api_settings.USER_ID_FIELD: user_id}).first()


def _is_refused(jti: str) -> bool:
    from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken

    return BlacklistedToken.objects.filter(token__jti=jti).exists()


def _swap_of(token):
    from ..models import RefreshTokenSwap

    return RefreshTokenSwap.objects.filter(jti=token[api_settings.JTI_CLAIM]).first()


def _become_successor(token, swap) -> None:
    """Turn the swapped token into the one that replaced it, claim by claim."""
    token[api_settings.JTI_CLAIM] = swap.successor_jti
    token["iat"], token["exp"] = swap.successor_iat, swap.successor_exp


class SessionBoundRefreshSerializer(TokenRefreshSerializer):
    """Preserve stock rotation/blacklist; reject a retired input credential."""

    @transaction.atomic
    def validate(self, attrs):
        grace = _grace()
        # With a grace time the refusal is read under the account lock, so two calls with one token meet its swap.
        refresh = (_SignedRefreshToken if grace else self.token_class)(attrs["refresh"])
        user = _locked_user(refresh)
        if user is None or not api_settings.USER_AUTHENTICATION_RULE(user) or getattr(user, "is_deleted", False):
            raise AuthenticationFailed("No active account found for the given token.", code="no_active_account")
        cutoff = getattr(user, "tokens_valid_after", None)
        if cutoff is not None:
            issued_at = refresh.get("iat")
            if type(issued_at) is not int or issued_at <= int(cutoff.timestamp()):
                raise AuthenticationFailed("Session was ended, sign in again.", code="token_revoked")
        from ..services.sign_in import must_set_up_second_factor

        # A session from before the requirement, or of a person who switched their factor off, ends here.
        if must_set_up_second_factor(user):
            raise AuthenticationFailed("A second factor is required, sign in again.", code="second_factor_required")
        # Hold the account lock through validation and stock issuance. A
        # concurrent cutoff either wins first or invalidates the issued pair.
        if grace and _is_refused(refresh[api_settings.JTI_CLAIM]):
            return self._repeat(refresh, user, grace)
        if self._is_young(refresh):
            return {"access": str(refresh.access_token), "refresh": attrs["refresh"]}
        data = super().validate(attrs)
        if grace and "refresh" in data:
            self._remember(refresh, data["refresh"])
        return data

    @staticmethod
    def _is_young(refresh) -> bool:
        days, issued_at = _option("ROTATION_DAYS"), refresh.get("iat")
        if not days or not api_settings.ROTATE_REFRESH_TOKENS or type(issued_at) is not int:
            return False
        return timezone.now() - datetime_from_epoch(issued_at) < timedelta(days=days)

    @staticmethod
    def _repeat(refresh, user, grace: timedelta) -> dict[str, str]:
        """A refused token once more: its successor within the grace time, a refusal otherwise."""
        swap = _swap_of(refresh)
        if swap is None:
            raise TokenError("Token is blacklisted")
        age = timezone.now() - swap.swapped_at
        if age > grace:
            # The successor stays: the holder of this one may be the person whose answer was lost.
            logger.warning("A swapped refresh token came back: user_id=%s, %d s after its swap", user.pk, age.total_seconds())
            raise TokenError("Token is blacklisted")
        if _is_refused(swap.successor_jti):
            raise TokenError("Token is blacklisted")
        _become_successor(refresh, swap)
        return {"access": str(refresh.access_token), "refresh": str(refresh)}

    @staticmethod
    def _remember(refresh, successor: str) -> None:
        from ..models import RefreshTokenSwap

        new = _SignedRefreshToken(successor)
        RefreshTokenSwap.objects.create(
            jti=refresh[api_settings.JTI_CLAIM], successor_jti=new[api_settings.JTI_CLAIM], successor_iat=new["iat"], successor_exp=new["exp"],
            swapped_at=timezone.now(), expires_at=datetime_from_epoch(refresh["exp"]),
        )


class SignOutOthersSerializer(SessionBoundRefreshSerializer):
    """One refresh token in, a new pair out; every other session of the person has ended.

    The token goes through all the checks of a renewal first. The old pair ends as well: a copy of it on another device is no
    better than any other session. If the answer is lost, this device signs in again like the rest.
    """

    def validate(self, attrs):
        from ..services.activity_service import ActivityService
        from ..services.sessions import end_all_sessions
        from ..signals import user_sessions_revoked
        from .. import tokens
        from ..services.sign_in import go_on

        with transaction.atomic():
            pair = super().validate(attrs)
            token = _SignedRefreshToken(pair.get("refresh") or attrs["refresh"])
            user = _locked_user(token)
            cutoff = end_all_sessions(user)
        # `iat` has whole seconds and the cutoff refuses its own second: the new pair is made in the next one.
        time.sleep(max(0.0, int(cutoff.timestamp()) + 1 - time.time()))
        fresh = go_on(user, token.get(tokens.SESSION_ID_CLAIM))
        meta = getattr(self.context.get("request"), "META", {})
        ActivityService.log_activity(
            user, "logout", description="Signed out on all other devices", user_agent=meta.get("HTTP_USER_AGENT", "")[:500],
        )
        user_sessions_revoked.send(sender=type(self), user_ids=[user.pk])
        return fresh


# The name of the stock serializer: the generated clients keep their types.
@extend_schema_serializer(component_name="TokenBlacklist")
class SessionBlacklistSerializer(TokenBlacklistSerializer):
    """Sign-out. A browser that never got its new token signs out with the old one: that ends the new one too."""

    @transaction.atomic
    def validate(self, attrs):
        grace = _grace()
        if not grace:
            return super().validate(attrs)
        refresh = _SignedRefreshToken(attrs["refresh"])
        _locked_user(refresh)
        if _is_refused(refresh[api_settings.JTI_CLAIM]):
            swap = _swap_of(refresh)
            if swap is None or timezone.now() - swap.swapped_at > grace or _is_refused(swap.successor_jti):
                raise TokenError("Token is blacklisted")
            _become_successor(refresh, swap)
        refresh.blacklist()
        return {}
