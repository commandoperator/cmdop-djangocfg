"""OTP request — generate a code, persist it, schedule delivery.

Split out of the original monolithic ``otp_service.py`` so the request
and verify paths can be tested and iterated on independently. Public
entry point: ``OTPService.request_otp`` (see service.py).
"""
from __future__ import annotations

import logging
from typing import Optional

from django.db import transaction
from django.utils import timezone

from django_cfg.apps.system.mailer.locales import best_supported

from ...models import CustomUser, OTPSecret
from ..brute_force_service import OTPRequestThrottle
from ..email_validator import EmailValidationError, validate_email_address
from ..known_networks import day_used_up
from .delivery import dispatch_otp_delivery
from .types import ConsentCapture, OTPRequestResult

logger = logging.getLogger(__name__)


@transaction.atomic
def request_otp(
    email: str,
    source_url: Optional[str] = None,
    accept_language: Optional[str] = None,
    consent: Optional[ConsentCapture] = None,
    site_key: Optional[str] = None,
    ip_address: str = "",
    existing_only: bool = False,
) -> OTPRequestResult:
    """Create the OTP and schedule its delivery. Returns OTPRequestResult."""
    cleaned_email = CustomUser.objects.clean_email(email)
    if not cleaned_email:
        return OTPRequestResult(success=False, error_code="invalid_email")

    # Deep email validation: syntax + disposable blocklist + MX check.
    try:
        cleaned_email = validate_email_address(cleaned_email)
    except EmailValidationError as exc:
        logger.info(f"OTP request rejected — invalid email {cleaned_email!r}: {exc}")
        return OTPRequestResult(success=False, error_code=exc.error_code)

    # A code that could not be used today is not sent.
    paused, retry_after = day_used_up(cleaned_email, ip_address)
    if paused:
        return OTPRequestResult(success=False, error_code="daily_limit", retry_after=retry_after)

    # Check send throttle
    allowed, reason, retry_after = OTPRequestThrottle.check_email(cleaned_email)
    if not allowed:
        logger.info(f"OTP request throttled for {cleaned_email}: {reason}, retry in {retry_after}s")
        return OTPRequestResult(success=False, error_code=reason, retry_after=retry_after)

    # No user is created or changed here: the address is not proven yet, anybody can type it. The row below keeps what
    # verify needs. Everything that depends on whether an account exists happens after the answer, in delivery, so
    # neither the answer nor its timing tells.
    unknown = CustomUser.objects.by_email(cleaned_email) is None
    pending = {
        "new_account": unknown and not existing_only,  # the latest request decides, also for a code it reuses
        "source_url": (source_url or "")[:2000],
        "site_key": (site_key or "")[:64],
        "language": (best_supported(accept_language) or "") if accept_language else "",
    }

    # Reuse an existing valid OTP, otherwise generate a new one
    existing_otp = OTPSecret.objects.filter(
        email__iexact=cleaned_email, is_used=False, expires_at__gt=timezone.now(),
    ).first()

    if existing_otp and existing_otp.is_valid:
        otp_obj = existing_otp
        otp_code = existing_otp.secret
        logger.info(f"Reusing active OTP for {cleaned_email}")
        for name, value in pending.items():
            setattr(existing_otp, name, value)
        # Latest explicit consent choice wins; a consent-less resend keeps it.
        if consent and consent.marketing_consent is not None:
            existing_otp.marketing_consent = consent.marketing_consent
            existing_otp.consent_disclosure_version = consent.disclosure_version
            existing_otp.consent_jurisdiction_hint = consent.jurisdiction_hint
        existing_otp.save(update_fields=[
            *pending, "marketing_consent", "consent_disclosure_version", "consent_jurisdiction_hint",
        ])
    else:
        # Invalidate old OTPs
        OTPSecret.objects.filter(email__iexact=cleaned_email, is_used=False).update(
            is_used=True
        )
        otp_code = OTPSecret.generate_otp()
        otp_obj = OTPSecret.objects.create(
            email=cleaned_email,
            secret=otp_code,
            marketing_consent=consent.marketing_consent if consent else None,
            consent_disclosure_version=consent.disclosure_version if consent else "",
            consent_jurisdiction_hint=consent.jurisdiction_hint if consent else "",
            **pending,
        )
        logger.info(f"Generated new OTP for {cleaned_email}")

    # Delivery runs after commit, off the request path.
    dispatch_otp_delivery(cleaned_email, otp_code, pending["language"], source_url, site_key, ip_address, existing_only)
    OTPRequestThrottle.record_sent(cleaned_email)

    return OTPRequestResult(
        success=True,
        resend_in=OTPRequestThrottle.cooldown_seconds(),
        expires_in=max(0, int((otp_obj.expires_at - timezone.now()).total_seconds())),
        code_length=len(otp_code),
    )
