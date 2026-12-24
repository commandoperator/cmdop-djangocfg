"""One finite charge."""

from __future__ import annotations

import uuid

from django.conf import settings
from django.db import models

from ..contract import Environment
from ..gateway.models import BillingAccount


class Payment(models.Model):
    """A one-time charge. Amounts are minor units (cents); `amount` is ours and never changes."""

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        PROCESSING = "processing", "Processing"
        REQUIRES_ACTION = "requires_action", "Requires action"
        SUCCEEDED = "succeeded", "Succeeded"
        REFUNDED = "refunded", "Refunded"
        CANCELLED = "cancelled", "Cancelled"
        MISMATCH = "mismatch", "Paid, but another amount than ours"

    #: The payer may still move these.
    OPEN = (Status.PENDING, Status.PROCESSING, Status.REQUIRES_ACTION)

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    account = models.ForeignKey(BillingAccount, on_delete=models.PROTECT, related_name="payments")
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    reference_kind = models.CharField(max_length=32, blank=True, help_text="What was paid for, in the host's words")
    reference_id = models.CharField(max_length=64, blank=True)
    provider = models.CharField(max_length=32)
    environment = models.CharField(max_length=8, choices=Environment)
    external_id = models.CharField(max_length=255, blank=True)
    status = models.CharField(max_length=16, choices=Status, default=Status.PENDING)
    amount = models.PositiveBigIntegerField()
    currency = models.CharField(max_length=3)
    amount_refunded = models.PositiveBigIntegerField(default=0)
    disputed = models.BooleanField(default=False)
    fulfilled_at = models.DateTimeField(null=True, blank=True, help_text="When the handler gave what was paid for")
    version = models.PositiveIntegerField(default=1, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "cfg_payments_payment"
        verbose_name = "Payment"
        verbose_name_plural = "Payments"
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["provider", "environment", "external_id"], condition=~models.Q(external_id=""), name="cfg_pay_payment_uniq",
            ),
        ]
        indexes = [
            models.Index(fields=["account", "status"], name="cfg_pay_payment_account_idx"),
            models.Index(fields=["reference_kind", "reference_id"], name="cfg_pay_payment_ref_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.pk} ({self.status})"

    @property
    def owner(self):
        return self.account.owner
