"""OTP verify — validate code, mark used, flip ``is_email_verified``, log in.

Split out of the original monolithic ``otp_service.py`` so this critical
path is independently testable. Public entry point: ``OTPService.verify_otp``
(see service.py).

The ``is_email_verified`` hook (sticky flag flipped on the first
successful OTP) lives here — see ``_mark_user_verified``.
"""
from __future__ import annotations

import logging
from typing import Optional

from django.db import IntegrityError, transaction
from django.utils import timezone

from django_cfg.core.config import get_current_config
from django_cfg.modules.django_telegram import DjangoTelegram

from ...models import CustomUser, OTPSecret
from ...signals import notify_failed_otp_attempt
from ...utils.notification_policy import sign_in_flow
from .. import fixed_codes, known_networks
from ..brute_force_service import CodeGuessLimit, OTPVerifyThrottle
from ..known_networks import closed
from ..registration import has_account, may_register
from .paused import tell_owner_codes_are_paused
from ..verification import mark_user_verified as _mark_user_verified

logger = logging.getLogger(__name__)

# Consumers that provision private development operators may require this
# capability. An installed older package must not enable that workflow.
PRIVILEGED_OTP_BYPASS_BLOCKED = True


def _allows_convenience_otp(user):
    """Convenience authentication is never a privileged-account credential."""
    return bool(user and user.is_active and not user.is_staff
                and not user.is_superuser and user.deleted_at is None)


def _persist_language(user: CustomUser, accept_language: Optional[str]) -> None:
    """Store the verifying browser's language, if it offered one and none is set."""
    if not accept_language:
        return
    try:
        from ..welcome import persist_user_language

        persist_user_language(user, accept_language)
    except Exception as e:  # never fail a login over a preference
        logger.debug(f"Could not persist language for {user.email}: {e}")


def _consent_context(otp_secret: OTPSecret) -> dict:
    """Consent evidence stored on the OTP row, stamped with the verify moment."""
    return {
        "marketing_consent": otp_secret.marketing_consent,
        "disclosure_version": otp_secret.consent_disclosure_version,
        "jurisdiction_hint": otp_secret.consent_jurisdiction_hint,
        "verified_at": timezone.now().isoformat(),
    }


def _latest_consent_context(cleaned_email: str) -> Optional[dict]:
    """Consent context from the newest OTP row for bypass verify paths.

    Development mode and a fixed code skip OTPSecret validation entirely, but
    a consent captured at request time must still reach the
    ``user_email_verified`` signal — otherwise dev behavior diverges from the
    real-OTP path.
    """
    otp_secret = (
        OTPSecret.objects.filter(email=cleaned_email).order_by("-created_at").first()
    )
    return _consent_context(otp_secret) if otp_secret else None


def _link_source(user: CustomUser, source_url: Optional[str]) -> None:
    if source_url:
        CustomUser.objects._link_user_to_source(user, source_url, is_new_user=False)


def _create_account(otp_secret: OTPSecret, cleaned_email: str) -> Optional[CustomUser]:
    """The account a proven address asked for, or None when it may not have one. Once per mailbox, also in parallel."""
    if not otp_secret.new_account or not may_register(cleaned_email, otp_secret.site_key or None):
        return None
    try:
        with transaction.atomic():
            user, user.just_registered = CustomUser.objects.register_user(cleaned_email, source_url=otp_secret.source_url or None)
    except IntegrityError:  # another sign-in (Google, a second code) created it a moment ago
        return CustomUser.objects.by_email(cleaned_email)
    logger.info("Created user %s after its address was proven", user.pk)
    return user


def _apply_request(user: CustomUser, otp_secret: OTPSecret, created: bool) -> None:
    """Carry over what the code request said, now that the address is proven."""
    if otp_secret.language and not user.language:
        user.language = otp_secret.language
        user.save(update_fields=["language"])
    if not created:
        _link_source(user, otp_secret.source_url)


def verify_otp(
    email: str,
    otp_code: str,
    source_url: Optional[str] = None,
    ip_address: Optional[str] = None,
    accept_language: Optional[str] = None,
) -> Optional[CustomUser]:
    """Verify OTP and return the user, or ``None``; see ``_verify_otp``."""
    with sign_in_flow():
        return _verify_otp(email, otp_code, source_url, ip_address, accept_language)


def _verify_otp(
    email: str,
    otp_code: str,
    source_url: Optional[str] = None,
    ip_address: Optional[str] = None,
    accept_language: Optional[str] = None,
) -> Optional[CustomUser]:
    """Verify OTP and return user if valid; ``None`` on any failure.

    ``accept_language`` is the verifying request's header. It matters because the
    welcome letter is sent from the verification signal, which carries no
    request — so unless the language is persisted *here*, a user who registered
    through a client that sent no header (an API call, a script) gets English
    even though the browser confirming the code said otherwise.
    """
    if not email or not otp_code:
        return None

    cleaned_email = CustomUser.objects.clean_email(email)
    cleaned_otp = otp_code.strip()
    if not cleaned_email or not cleaned_otp:
        return None

    # Check verify lockout
    if closed(cleaned_email, ip_address)[0]:
        logger.warning(f"OTP verify blocked - account locked: {cleaned_email}")
        notify_failed_otp_attempt(
            cleaned_email, ip_address=ip_address,
            reason="Account locked due to too many failed attempts",
        )
        return None

    # 1. Development convenience applies only to an existing regular user.
    dev_user = _try_dev_bypass(cleaned_email, source_url)
    if dev_user is not None:
        _persist_language(dev_user, accept_language)
        _mark_user_verified(dev_user, consent=_latest_consent_context(cleaned_email))
        return dev_user

    # 2. An account with a fixed code of its own (a store's reviewer). Never staff.
    test_user = CustomUser.objects.by_email(cleaned_email)
    if fixed_codes.fixed_code(test_user) is not None:
        if _verify_test_account(test_user, cleaned_email, cleaned_otp, source_url, ip_address) is None:
            return None
        _persist_language(test_user, accept_language)
        _mark_user_verified(test_user, consent=_latest_consent_context(cleaned_email))
        return test_user

    # 3. Normal validation against OTPSecret
    return _verify_real_otp(
        cleaned_email, cleaned_otp, source_url, ip_address, accept_language
    )


def _try_dev_bypass(cleaned_email: str, source_url: Optional[str]) -> Optional[CustomUser]:
    try:
        config = get_current_config()
        logger.info(
            f"[OTP] Config retrieved: {config is not None}, "
            f"is_development: {config.is_development if config else 'N/A'}"
        )
        if not (config and config.is_development):
            return None

        logger.info(f"[DEV MODE] Bypassing OTP verification for {cleaned_email}")
        user = CustomUser.objects.by_email(cleaned_email)
        if user is None:
            # Any code works for a sign-up too, as for an existing user, but only after a request for this address.
            pending = OTPSecret.objects.filter(
                email__iexact=cleaned_email, new_account=True, is_used=False, expires_at__gt=timezone.now(),
            ).first()
            with transaction.atomic():
                if pending is not None and pending.claim():
                    user = _create_account(pending, cleaned_email)
            if user is not None:
                _apply_request(user, pending, created=True)

        # Do not substitute another identity, accept disabled accounts, or
        # bypass a staff/superuser credential even on a development server.
        if not _allows_convenience_otp(user):
            return None

        logger.info(f"[DEV MODE] Logging in as: {user.email} (superuser: {user.is_superuser})")
        _link_source(user, source_url)

        try:
            DjangoTelegram.send_info("Development OTP Login", {
                "Email (requested)": cleaned_email,
                "Email (actual)": user.email,
                "Username": user.username,
                "Source URL": source_url or "Direct",
                "Login Time": timezone.now().strftime("%Y-%m-%d %H:%M:%S UTC"),
                "User ID": user.id,
                "Is Superuser": user.is_superuser,
                "Mode": "🔧 DEVELOPMENT (OTP Bypassed)",
            })
        except Exception as telegram_error:
            logger.error(f"Failed to send Telegram dev login notification: {telegram_error}")
        return user

    except Exception as e:
        logger.error(f"Error checking development mode: {e}")
        return None  # fall through to normal validation


def _verify_test_account(
    user: CustomUser, cleaned_email: str, cleaned_otp: str, source_url: Optional[str], ip_address: Optional[str],
) -> Optional[CustomUser]:
    """An account with a fixed code: only that code counts, and wrong ones count like everybody's."""
    # The try is taken before the comparison, so parallel guesses cannot pass the daily limit.
    own = known_networks.rules(cleaned_email, ip_address)
    tries = own or (CodeGuessLimit.of(cleaned_email),)
    number = known_networks.take(tries)
    if not number:
        return None
    if not fixed_codes.is_right(user, cleaned_otp):
        logger.warning("Wrong code for test account %s", user.pk)
        if len(own) != 1 and number == tries[-1].most:  # once a day: this code stays the same tomorrow, unlike everybody else's
            logger.error(
                "All %d tries of a day on test account %s were wrong: until they come back it opens only from networks that have signed in "
                "before. A store's review robot does this too, then leave it. Is no review open, somebody guesses the fixed code: "
                "give the account a new one.", number, user.pk,
            )
        if not own:
            OTPVerifyThrottle.record_failure(cleaned_email)
        notify_failed_otp_attempt(cleaned_email, ip_address=ip_address, reason="Wrong code for a test account")
        return None
    for one in tries:
        one.give_back()
    if not own:  # else the others' lock stays: that somebody knows the code opens nothing for them
        OTPVerifyThrottle.record_success(cleaned_email)
    logger.info("Test account %s signed in with its fixed code", user.pk)
    _link_source(user, source_url)
    try:
        DjangoTelegram.send_warning("Test Account Login", {
            "Email": cleaned_email,
            "Username": user.username,
            "Source URL": source_url or "Direct",
            "Login Time": timezone.now().strftime("%Y-%m-%d %H:%M:%S UTC"),
            "User ID": user.id,
        })
    except Exception as telegram_error:
        logger.error(f"Failed to send Telegram test account notification: {telegram_error}")
    return user


def _verify_real_otp(
    cleaned_email: str, cleaned_otp: str,
    source_url: Optional[str], ip_address: Optional[str],
    accept_language: Optional[str] = None,
) -> Optional[CustomUser]:
    try:
        live = OTPSecret.objects.filter(email__iexact=cleaned_email, is_used=False, expires_at__gt=timezone.now())
        number = None
        if live.exists():
            number = CodeGuessLimit.take(cleaned_email)
            if not number:  # parallel guesses used up the day after the check above
                return None
        otp_secret = live.filter(secret=cleaned_otp).first()

        if not otp_secret or not otp_secret.is_valid:
            logger.warning(f"Invalid OTP for {cleaned_email}")
            if number == CodeGuessLimit.tries():
                tell_owner_codes_are_paused(cleaned_email)
            just_locked, _ = OTPVerifyThrottle.record_failure(cleaned_email)
            if just_locked:
                logger.warning(f"OTP brute-force lockout triggered for {cleaned_email}")
            try:
                notify_failed_otp_attempt(
                    cleaned_email, ip_address=ip_address,
                    reason="Invalid or expired OTP",
                )
            except Exception as e:
                logger.error(f"Failed to send failed OTP notification: {e}")
            return None

        created = False
        with transaction.atomic():
            if not otp_secret.claim():
                logger.info("OTP for %s was just used by a parallel request", cleaned_email)
                return None
            user = CustomUser.objects.by_email(cleaned_email)
            refused = not has_account(user) and not may_register(cleaned_email, otp_secret.site_key or None)
            if refused:
                user = None
            elif user is None:
                user = _create_account(otp_secret, cleaned_email)
                created = user is not None

        # Not a new sign-up: the account was deleted or disabled after the code went out, or registration is closed.
        if user is None or not user.is_active:
            logger.warning(
                f"[DELETED ACCOUNT] OTP verified but there is no active account: {cleaned_email}"
            )
            if user is None:
                OTPVerifyThrottle.record_failure(cleaned_email)  # no account: a hit looks like any wrong code
            notify_failed_otp_attempt(
                cleaned_email, ip_address=ip_address,
                reason="No active account, or registration is closed",
            )
            return None

        _apply_request(user, otp_secret, created)
        # Before announcing: the welcome receiver reads `user.language`.
        _persist_language(user, accept_language)
        _mark_user_verified(user, consent=_consent_context(otp_secret))
        _link_source(user, source_url)

        try:
            DjangoTelegram.send_success("New User Registered" if created else "Successful OTP Login", {
                "Email": cleaned_email,
                "Username": user.username,
                "Source URL": source_url or "Direct",
                "Login Time": timezone.now().strftime("%Y-%m-%d %H:%M:%S UTC"),
                "User ID": user.id,
            })
            logger.info(f"Telegram OTP verification notification sent for {cleaned_email}")
        except ImportError:
            logger.warning(
                "django_cfg DjangoTelegram not available for OTP verification notifications"
            )
        except Exception as telegram_error:
            logger.error(
                f"Failed to send Telegram OTP verification notification: {telegram_error}"
            )

        OTPVerifyThrottle.record_success(cleaned_email)
        CodeGuessLimit.give_back(cleaned_email)
        logger.info(f"OTP verified for {cleaned_email}")
        return user


    except Exception as e:
        logger.error(f"Error verifying OTP: {e}")
        return None
