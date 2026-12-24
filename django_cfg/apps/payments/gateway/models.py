"""Who an owner is to a payer, and which events the payer sent."""

from __future__ import annotations

import uuid

from django.conf import settings
from django.db import models

from ..contract import Environment, Topic


def get_owner_model_name() -> str:
    """`PaymentsConfig.owner_model`, as django-cfg wrote it into the settings."""
    return getattr(settings, "CFG_PAYMENTS_OWNER_MODEL", settings.AUTH_USER_MODEL)


class BillingAccount(models.Model):
    """An owner as payers know them. The only payments table that points at the host's own model.

    Deleting the owner leaves this row with no owner, so records of money stay, and a subscription that nobody owns any
    more is visible until it is ended. Its row lock is what keeps two decisions about one owner apart.
    """

    owner = models.OneToOneField(
        get_owner_model_name(), on_delete=models.SET_NULL, null=True, blank=True, related_name="billing_account",
    )
    owner_ref = models.CharField(max_length=64, help_text="The owner's primary key, kept after the owner is deleted")
    token = models.UUIDField(
        default=uuid.uuid4, unique=True, editable=False, help_text="How payers name this account: never the owner's own id",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "cfg_payments_account"
        verbose_name = "Billing account"
        verbose_name_plural = "Billing accounts"

    def __str__(self) -> str:
        return str(self.owner) if self.owner_id else f"deleted owner {self.owner_ref}"


class ProviderCustomer(models.Model):
    """The payer's own number for an account. A test number and a live one look alike, so the environment is kept."""

    account = models.ForeignKey(BillingAccount, on_delete=models.PROTECT, related_name="customers")
    provider = models.CharField(max_length=32)
    environment = models.CharField(max_length=8, choices=Environment)
    external_id = models.CharField(max_length=255)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "cfg_payments_customer"
        verbose_name = "Customer at the payer"
        verbose_name_plural = "Customers at the payer"
        constraints = [
            models.UniqueConstraint(fields=["provider", "environment", "external_id"], name="cfg_pay_customer_uniq"),
        ]

    def __str__(self) -> str:
        return self.external_id


class ProviderEvent(models.Model):
    """One event of a payer: received once, tried until it is done. It keeps no payload: the state is asked for anew."""

    provider = models.CharField(max_length=32)
    environment = models.CharField(max_length=8, choices=Environment)
    event_id = models.CharField(max_length=255)
    event_type = models.CharField(max_length=128)
    topic = models.CharField(max_length=16, choices=Topic)
    subject_id = models.CharField(max_length=255, help_text="The payer's id of the charge or subscription")
    received_at = models.DateTimeField(auto_now_add=True)
    processed_at = models.DateTimeField(null=True, blank=True)
    attempts = models.PositiveIntegerField(default=0)
    error = models.TextField(blank=True)

    class Meta:
        db_table = "cfg_payments_event"
        verbose_name = "Event"
        verbose_name_plural = "Events"
        ordering = ["-received_at"]
        constraints = [
            models.UniqueConstraint(fields=["provider", "environment", "event_id"], name="cfg_pay_event_uniq"),
        ]
        indexes = [
            models.Index(fields=["received_at"], condition=models.Q(processed_at=None), name="cfg_pay_event_undone_idx"),
            models.Index(fields=["subject_id"], name="cfg_pay_event_subject_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.event_type} {self.event_id}"
