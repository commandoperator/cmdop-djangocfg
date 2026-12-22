"""
Authentication models (OTP, etc.).
"""

import secrets
import string
from datetime import timedelta

from django.db import models
from django.utils import timezone


class OTPSecret(models.Model):
    """Stores One-Time Passwords for authentication."""

    email = models.EmailField(db_index=True)
    secret = models.CharField(max_length=6)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    is_used = models.BooleanField(default=False)

    # Marketing-consent intent captured with the OTP request (null = not asked).
    # Handed to the email-verified hook once the address is proven on verify.
    marketing_consent = models.BooleanField(null=True, blank=True, default=None)
    consent_disclosure_version = models.CharField(max_length=64, blank=True, default="")
    consent_jurisdiction_hint = models.CharField(max_length=8, blank=True, default="")

    # What the account gets if this code creates it. Nothing is written to a user before the code is proven.
    new_account = models.BooleanField(
        default=False, db_default=False, help_text="Asked for by an address without an account; a right code creates it.")
    source_url = models.CharField(max_length=2000, blank=True, default="", db_default="")
    site_key = models.CharField(max_length=64, blank=True, default="", db_default="")
    language = models.CharField(max_length=10, blank=True, default="", db_default="")

    #: How long a code stays valid. Named because the email states this number
    #: to the recipient — a literal in both places drifts the moment one moves,
    #: and the letter is the copy nobody re-checks against the model.
    EXPIRY_MINUTES = 10

    def save(self, *args, **kwargs):
        if not self.expires_at:
            self.expires_at = timezone.now() + timedelta(minutes=self.EXPIRY_MINUTES)
        super().save(*args, **kwargs)

    @staticmethod
    def generate_otp(length=None):
        """Generate random numeric OTP: ``OTP_CODE_LENGTH`` digits, 4 (default) or 6."""
        if length is None:
            from django.conf import settings

            length = 6 if getattr(settings, "OTP_CODE_LENGTH", 4) == 6 else 4
        return "".join(secrets.choice(string.digits) for _ in range(length))

    @property
    def is_valid(self):
        """Check if OTP is still valid."""
        return not self.is_used and timezone.now() < self.expires_at

    def claim(self) -> bool:
        """Spend the code. False when a parallel request already did: one code signs in once."""
        self.is_used = True
        return bool(type(self).objects.filter(pk=self.pk, is_used=False).update(is_used=True))

    def mark_used(self):
        """Mark OTP as used."""
        self.is_used = True
        self.save(update_fields=["is_used"])

    def __str__(self):
        return f"OTP for {self.email}"

    class Meta:
        app_label = 'django_cfg_accounts'
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["email", "is_used", "expires_at"]),
        ]
