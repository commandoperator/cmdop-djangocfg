"""A continuing agreement with an owner, and the purchase in progress."""

from __future__ import annotations

from django.db import models

from ..contract import FINAL, GRANTING, Environment, SubscriptionStatus
from ..gateway.models import BillingAccount


class Subscription(models.Model):
    """What a payer says about one subscription. Written only from the payer's own answer, never by hand.

    Two live ones of one owner are allowed here on purpose: both are being paid, and refusing the second row would hide
    that. The purchase is what refuses a second one.
    """

    account = models.ForeignKey(
        BillingAccount, on_delete=models.PROTECT, null=True, blank=True, related_name="subscriptions",
        help_text="Empty: it carries our mark, but we do not know whose it is",
    )
    provider = models.CharField(max_length=32)
    environment = models.CharField(max_length=8, choices=Environment)
    external_id = models.CharField(max_length=255)
    customer_id = models.CharField(max_length=255, blank=True)
    product_id = models.CharField(max_length=255, help_text="The payer's price or product")
    quantity = models.PositiveIntegerField(default=1)
    status = models.CharField(max_length=16, choices=SubscriptionStatus)
    raw_status = models.CharField(max_length=64, blank=True, help_text="The payer's own word")
    access_until = models.DateTimeField(null=True, blank=True)
    auto_renews = models.BooleanField(default=False)
    planned_product_id = models.CharField(max_length=255, blank=True)
    planned_at = models.DateTimeField(null=True, blank=True)
    replaces = models.ForeignKey("self", on_delete=models.SET_NULL, null=True, blank=True, related_name="replaced_by")
    version = models.PositiveIntegerField(default=1, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "cfg_payments_subscription"
        verbose_name = "Subscription"
        verbose_name_plural = "Subscriptions"
        ordering = ["pk"]
        constraints = [
            models.UniqueConstraint(fields=["provider", "environment", "external_id"], name="cfg_pay_sub_uniq"),
        ]
        indexes = [models.Index(fields=["account", "status"], name="cfg_pay_sub_account_idx")]

    def __str__(self) -> str:
        return f"{self.external_id} ({self.status})"

    @property
    def owner(self):
        return self.account.owner if self.account_id else None

    @property
    def is_granting(self) -> bool:
        return self.status in GRANTING

    @property
    def is_final(self) -> bool:
        return self.status in FINAL


class OpenCheckout(models.Model):
    """The last payment page of an account. One at a time: two open pages are two payments."""

    account = models.ForeignKey(BillingAccount, on_delete=models.CASCADE, related_name="open_checkouts")
    provider = models.CharField(max_length=32)
    environment = models.CharField(max_length=8, choices=Environment)
    page_id = models.CharField(max_length=255, blank=True)
    claim = models.UUIDField(null=True, blank=True, help_text="Set while one request is opening a page")
    claimed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "cfg_payments_open_checkout"
        verbose_name = "Open payment page"
        verbose_name_plural = "Open payment pages"
        constraints = [
            models.UniqueConstraint(fields=["account", "provider", "environment"], name="cfg_pay_open_checkout_uniq"),
        ]

    def __str__(self) -> str:
        return self.page_id or "opening"
