"""Background delivery of the OTP email and operator notification.

Rendering the letter, logging the send and talking to Telegram do not belong on
the request path: the client only needs the OTP row to exist. Delivery is
scheduled with ``transaction.on_commit`` so a worker can never run before the
row it announces is visible, and it runs on a daemon thread so it works with no
queue configured.
"""
from __future__ import annotations

import logging
from typing import Optional

from django.db import transaction
from django.utils import timezone

from django_cfg.core.utils.background import run_detached

logger = logging.getLogger(__name__)


def _run_inline() -> bool:
    """Run synchronously under the test runner (locmem mail backend).

    A thread outliving the test races the runner's rollback.
    """
    try:
        from django_cfg.modules.django_email.service import DjangoEmailService

        return DjangoEmailService._is_running_under_tests()
    except Exception:
        return False


def _notify_operators_failure(email: str, error: Exception) -> None:
    try:
        from django_cfg.modules.django_telegram import DjangoTelegram

        DjangoTelegram.send_warning(
            "OTP delivery failed",
            {"Email": email, "Error": type(error).__name__},
        )
    except Exception as exc:  # pragma: no cover - telegram is best effort
        logger.warning("Could not notify operators about OTP delivery failure (%s)", type(exc).__name__)


def deliver_otp(
    email: str,
    otp_code: str,
    language: str = "",
    source_url: Optional[str] = None,
    site_key: Optional[str] = None,
    ip_address: str = "",
    existing_only: bool = False,
) -> None:
    """Send the OTP email and the Telegram operator notice. Never raises.

    An address without an account is asked about here, off the request path: closed registration and the site's daily
    limit send nothing, and the visitor cannot tell. ``site_key`` is captured on the request thread: the worker has no
    request to ask which site the visitor was on.
    """
    from django_cfg.apps.system.mailer.locales import match_supported
    from django_cfg.core.site import site_for

    from ...models import CustomUser
    from ...models.sign_in_count import SignInStep
    from ...utils.notifications import AccountNotifications
    from ..registration import has_account, may_register, take_new_address_code
    from ..fixed_codes import fixed_code
    from ..sign_in_totals import count

    try:
        user = CustomUser.objects.by_email(email)
        is_new_user = not has_account(user)
        if is_new_user:
            if existing_only:
                logger.info("OTP not sent: no account, and the request was for signing in only")
                count(SignInStep.NOT_SENT, "code", site=site_key or "", reason="no_account")
                return
            if not may_register(email, site_key):
                logger.info("OTP not sent: registration is closed and the address is not invited")
                count(SignInStep.NOT_SENT, "code", site=site_key or "", reason="registration_closed")
                return
            if not take_new_address_code(site_key, ip_address):
                count(SignInStep.NOT_SENT, "code", site=site_key or "", reason="site_limit")
                return
            # Never saved: the letter only needs an address and a language.
            user = user or CustomUser(email=email, language=language)

        if fixed_code(user) is not None:
            logger.info(f"[TEST ACCOUNT] Skipping OTP email for {email}")
        else:
            AccountNotifications.send_otp_notification(
                user=user,
                otp_code=otp_code,
                is_new_user=is_new_user,
                source_url=source_url,
                # The letter answers the page in front of the person, so its language wins over the one stored long ago.
                locale=match_supported(language),
                site=site_for(key=site_key) if is_new_user else site_key,  # an unsaved user has no site of its own
                send_email=True,
                send_telegram=False,
            )
            if is_new_user:
                count(SignInStep.NEW_ADDRESS, "code", site=site_key or "")

        _notify_operators(user, is_new_user, source_url, site_key)
    except Exception as exc:
        logger.error("OTP delivery failed for %s (%s)", email, type(exc).__name__)
        count(SignInStep.LETTER_FAILED, "code", site=site_key or "")
        _notify_operators_failure(email, exc)


def _notify_operators(
    user, is_new_user: bool, source_url: Optional[str], site_key: Optional[str] = None
) -> None:
    """Tell operators a code was asked for. Never the code: whoever reads the chat could sign in with it."""
    try:
        from django_cfg.modules.django_telegram import DjangoTelegram

        from ..fixed_codes import fixed_code

        no_letter = fixed_code(user) is not None
        data = {
            "Email": user.email,
            "User Type": "New User" if is_new_user else "Existing User",
            "Source URL": source_url or "Direct",
            "Site": site_key or "default",
            "Timestamp": timezone.now().strftime("%Y-%m-%d %H:%M:%S UTC"),
        }
        if no_letter:
            data["Mode"] = "TEST ACCOUNT (Email skipped)"

        if is_new_user:
            DjangoTelegram.send_success("New User OTP Request", data)
        elif no_letter:
            DjangoTelegram.send_warning("Test Account OTP Request", data)
        else:
            DjangoTelegram.send_info("OTP Login Request", data)
    except ImportError:
        logger.warning("DjangoTelegram not available for OTP notifications")
    except Exception as exc:
        logger.error("Failed to send Telegram OTP notification (%s)", type(exc).__name__)


def dispatch_otp_delivery(
    email: str,
    otp_code: str,
    language: str = "",
    source_url: Optional[str] = None,
    site_key: Optional[str] = None,
    ip_address: str = "",
    existing_only: bool = False,
) -> None:
    """Schedule delivery to start once the surrounding transaction commits."""

    def _start() -> None:
        args = (email, otp_code, language, source_url, site_key, ip_address, existing_only)
        if _run_inline():
            deliver_otp(*args)
            return
        run_detached(deliver_otp, *args, name="django-cfg-otp-delivery")

    transaction.on_commit(_start)
