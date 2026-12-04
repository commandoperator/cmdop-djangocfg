"""Durable finite allocations for ready-chat monetary admission.

Rows contain opaque scope identifiers and integer USD microdollars, never
credentials, prompts or provider payloads. Accounting survives chat pruning.
An allocation is explicitly provisioned; configuration does not create credit.
"""

from __future__ import annotations

from django.db import models
from django.db.models import F, Q
from django.utils import timezone


class ChatSpendAllocation(models.Model):
    """One approved finite allocation. A new approval has a new UUID.

    Scope, ceiling and validity window are immutable in PostgreSQL. Disabling
    admission does not erase a reservation or prevent its later settlement.
    """

    id = models.UUIDField(primary_key=True, editable=False)
    workload = models.CharField(max_length=200)
    provider_scope = models.CharField(max_length=200)
    currency = models.CharField(max_length=3, default="USD", editable=False)
    ceiling_micro_usd = models.PositiveBigIntegerField()
    reserved_micro_usd = models.PositiveBigIntegerField(default=0, editable=False)
    spent_micro_usd = models.PositiveBigIntegerField(default=0, editable=False)
    enabled = models.BooleanField(default=False)
    valid_from = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now, editable=False)
    updated_at = models.DateTimeField(default=timezone.now, editable=False)

    class Meta:
        db_table = "cfg_chat_spend_allocation"
        constraints = [
            models.CheckConstraint(
                condition=~Q(workload="") & ~Q(provider_scope=""),
                name="cfg_chat_spend_scope_ok",
            ),
            models.CheckConstraint(condition=Q(currency="USD"), name="cfg_chat_spend_usd_only"),
            # Subtraction avoids overflowing bigint when checking two large counters.
            models.CheckConstraint(
                condition=Q(reserved_micro_usd__lte=F("ceiling_micro_usd") - F("spent_micro_usd")),
                name="cfg_chat_spend_within_limit",
            ),
            models.CheckConstraint(
                condition=Q(expires_at__isnull=True) | Q(expires_at__gt=F("valid_from")),
                name="cfg_chat_spend_valid_window",
            ),
        ]


class ChatSpendReservation(models.Model):
    """One assistant attempt. Retrying creates a new answer, never a new claim on this row."""

    class State(models.TextChoices):
        RESERVED = "reserved"
        DISPATCHED = "dispatched"
        UNKNOWN = "unknown"
        SETTLED = "settled"
        RELEASED = "released"

    answer_id = models.UUIDField(primary_key=True, editable=False)
    allocation = models.ForeignKey(ChatSpendAllocation, on_delete=models.PROTECT, related_name="reservations")
    workload = models.CharField(max_length=200)
    provider_scope = models.CharField(max_length=200)
    tenant_id = models.CharField(max_length=200, blank=True)
    owner_id = models.CharField(max_length=200)
    thread_id = models.UUIDField()
    user_message_id = models.UUIDField()
    client_id = models.UUIDField(null=True, blank=True)
    bound_fingerprint = models.CharField(max_length=64)
    reserve_micro_usd = models.PositiveBigIntegerField()
    state = models.CharField(max_length=10, choices=State.choices, default=State.RESERVED)
    charged_micro_usd = models.PositiveBigIntegerField(null=True, blank=True)
    receipt_id = models.CharField(max_length=128, blank=True, default="")
    created_at = models.DateTimeField(default=timezone.now, editable=False)
    dispatched_at = models.DateTimeField(null=True, blank=True)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "cfg_chat_spend_reservation"
        indexes = [models.Index(fields=["allocation", "state"], name="cfg_chat_spend_allocation_idx")]
        constraints = [
            models.UniqueConstraint(
                fields=["provider_scope", "receipt_id"], condition=Q(state="settled"),
                name="cfg_chat_spend_receipt_uniq",
            ),
            models.CheckConstraint(
                condition=~Q(workload="") & ~Q(provider_scope="") & ~Q(owner_id="") & ~Q(bound_fingerprint=""),
                name="cfg_chat_spend_record_scope",
            ),
            models.CheckConstraint(condition=Q(reserve_micro_usd__gt=0), name="cfg_chat_spend_bound_positive"),
            models.CheckConstraint(
                condition=Q(charged_micro_usd__isnull=True) | Q(charged_micro_usd__lte=F("reserve_micro_usd")),
                name="cfg_chat_spend_charge_bounded",
            ),
            models.CheckConstraint(
                condition=(
                    Q(
                        state__in=["reserved", "dispatched", "unknown"],
                        charged_micro_usd__isnull=True,
                        receipt_id="",
                        resolved_at__isnull=True,
                    )
                    | (
                        Q(state="settled", charged_micro_usd__isnull=False, resolved_at__isnull=False)
                        & ~Q(receipt_id="")
                    )
                    | Q(state="released", charged_micro_usd=0, receipt_id="", resolved_at__isnull=False)
                ),
                name="cfg_chat_spend_state_valid",
            ),
            models.CheckConstraint(
                condition=~Q(state="dispatched") | Q(dispatched_at__isnull=False),
                name="cfg_chat_spend_dispatch_mark",
            ),
        ]
