"""The accounts of `TEST_ACCOUNTS__CODES`: a store's reviewer, an automated check. `manage.py review_accounts` is the way in."""

from __future__ import annotations

from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from django_cfg.core.state import get_current_config

from .fixed_codes import fixed_code

#: A reviewer who has just deleted the account must be able to see that it is gone.
GRACE = timedelta(hours=1)


def addresses() -> list[str]:
    settings = getattr(get_current_config(), "test_accounts", None)
    return settings.emails if settings else []


def why_not(email: str) -> str | None:
    """What keeps the code of this address from opening its account now, or None."""
    from django.conf import settings

    from django_cfg.apps.system.totp.services import TOTPService
    from django_cfg.modules.base import BaseCfgModule

    from ..models import CustomUser
    from .brute_force_service import CodeGuessLimit, OTPVerifyThrottle

    user = CustomUser.objects.by_email(email)
    if user is None:
        return "deleted" if _was_deleted(email) else "there is no account"
    if user.email.lower() != email:
        return f"the mailbox belongs to user {user.pk} under another spelling"
    if user.is_staff or user.is_superuser:
        return "staff never signs in with a fixed code"
    if not user.is_test_account:
        return "not marked as a test account"
    if not user.is_active:
        return "switched off"
    if fixed_code(user) is None:
        return "no code"
    if len(get_current_config().test_accounts.code_for(email)) != (6 if getattr(settings, "OTP_CODE_LENGTH", 4) == 6 else 4):
        return "its code has another length than the form"
    if OTPVerifyThrottle.is_locked(email)[0] or CodeGuessLimit.used_up(email)[0]:
        return "locked after wrong codes: manage.py otp_reset_throttle --email ADDRESS"
    if BaseCfgModule().is_totp_enabled() and TOTPService.has_active_device(user):
        return "it has an authenticator, which the reviewer has not"
    return None


def number(email: str) -> int | None:
    """The user's id: what may stand in a log. The address is the half of the secret that nobody can guess."""
    from ..models import CustomUser

    user = CustomUser.objects.by_email(email)
    return user.pk if user else None


def _was_deleted(email: str):
    from ..models import CustomUser

    return CustomUser.objects.filter(email__iexact=email, deleted_at__isnull=False, is_test_account=True).order_by("-deleted_at").first()


def _is_a_persons(user) -> bool:
    """Somebody has used it. A code that several people know must not open it."""
    return bool(user.last_login or user.is_email_verified or user.has_usable_password() or user.oauth_connections.exists())


def _make(email: str) -> str:
    from ..models import CustomUser

    CustomUser.objects.create_user(email=email, password=None, is_active=True, is_test_account=True)
    return "made"


@transaction.atomic
def open_account(email: str) -> str:
    """Makes a missing account, switches one on. Says what it did; an account that must not have a fixed code is left alone."""
    from ..models import CustomUser

    user = CustomUser.objects.by_email(email)
    if user is None:
        return _make(email)
    if user.email.lower() != email or user.is_staff or user.is_superuser:
        return "left alone"
    if not user.is_test_account and _is_a_persons(user):
        return "left alone: a person uses this account; tick it in the admin if it is meant"
    if user.is_test_account and user.is_active:
        return "open already"
    user.is_test_account = user.is_active = True
    user.save(update_fields=["is_test_account", "is_active"])
    return "switched on"


@transaction.atomic
def reopen_account(email: str) -> str:
    """Only what the reviewer deleted. An account that was switched off, or never made, stays as it is."""
    from ..models import CustomUser

    gone = _was_deleted(email)
    if gone is None or CustomUser.objects.by_email(email) is not None:
        return "nothing to do"
    if gone.deleted_at > timezone.now() - GRACE:
        return "deleted within the last hour, waits"
    return _make(email)


def reopen_deleted() -> dict[str, str]:
    """For a schedule of the project. By the user's id, for the log of the worker; an account that waits has none."""
    said = {}
    for place, email in enumerate(addresses(), start=1):
        done = reopen_account(email)
        said[f"account {place}, user {number(email)}"] = done
    return said


@transaction.atomic
def switch_off(email: str) -> str:
    from ..models import CustomUser

    user = CustomUser.objects.by_email(email)
    if user is None:
        return "there is no account"
    if user.email.lower() != email or not user.is_test_account or user.is_staff or user.is_superuser:
        return "left alone: no test account"
    user.is_active, user.tokens_valid_after = False, timezone.now()
    user.save(update_fields=["is_active", "tokens_valid_after"])
    return "switched off"


__all__ = ["addresses", "number", "open_account", "reopen_account", "reopen_deleted", "switch_off", "why_not"]
