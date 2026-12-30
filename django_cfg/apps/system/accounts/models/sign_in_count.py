"""How many came to sign in, how many got in, and why not. Numbers only."""

from django.db import models


class SignInStep(models.TextChoices):
    ASKED = "asked", "Asked"  # a code requested, a provider opened
    REFUSED = "refused", "Refused"  # told to the person, with the reason
    NOT_SENT = "not_sent", "No letter"  # not told: the answer was the usual one
    LETTER_FAILED = "letter_failed", "Letter failed"
    NEW_ADDRESS = "new_address", "Letter to a new address"
    WRONG = "wrong", "Wrong code"
    PROVED = "proved", "Proved"  # the code, the password or the provider's answer was right
    ACCOUNT_MADE = "account_made", "New account"
    SIGNED_IN = "signed_in", "Signed in"


class SignInCount(models.Model):
    """One number for a day (UTC), a site, a way in, a step and a reason. Every word is from a closed list; there is no
    address, person or IP. Written by ``services/sign_in_totals.py``."""

    day = models.DateField()
    site = models.CharField(max_length=64, blank=True, default="")
    app = models.CharField(max_length=32, blank=True, default="", help_text="The calling app, a word of `registration.apps`; empty when it did not say.")
    way = models.CharField(max_length=32, help_text="code, password, google, github ...; second_factor for a sign-in finished by one.")
    step = models.CharField(max_length=16, choices=SignInStep.choices)
    reason = models.CharField(max_length=40, blank=True, default="")
    count = models.PositiveBigIntegerField(default=0)
    last_seen = models.DateTimeField()

    class Meta:
        app_label = "django_cfg_accounts"
        verbose_name = "Sign-in total"
        verbose_name_plural = "Sign-in totals"
        ordering = ["-day", "site", "app", "way", "step", "reason"]
        constraints = [
            models.UniqueConstraint(fields=["day", "site", "app", "way", "step", "reason"], name="cfg_sign_in_count_key"),
        ]

    def __str__(self) -> str:
        return f"{self.day} {self.site} {self.app} {self.way} {self.step} {self.reason}: {self.count}"
