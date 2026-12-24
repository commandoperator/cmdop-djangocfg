"""The admin barrel: every child's admin, read-only. Money is changed at the payer, by a service or a command."""

from __future__ import annotations

from django.contrib import admin

from django_cfg.modules.django_admin import (
    AdminConfig,
    BadgeField,
    BooleanField,
    DateTimeField,
    TextField,
)
from django_cfg.modules.django_admin.base import PydanticAdmin

from .charges.models import Payment
from .gateway.models import BillingAccount, ProviderCustomer, ProviderEvent
from .subscriptions.models import OpenCheckout, Subscription


class ReadOnlyAdmin(PydanticAdmin):
    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Subscription)
class SubscriptionAdmin(ReadOnlyAdmin):
    config = AdminConfig(
        model=Subscription,
        select_related=["account", "account__owner"],
        list_display=["external_id", "account", "product_id", "quantity", "status", "access_until", "auto_renews", "environment", "provider"],
        display_fields=[
            TextField(name="external_id", title="Subscription", monospace=True, truncate=32),
            TextField(name="product_id", title="Product", monospace=True, truncate=32),
            BadgeField(name="status", title="Status", label_map={
                "active": "success", "grace": "warning", "on_hold": "danger", "incomplete": "secondary", "pending": "secondary",
                "ended": "secondary", "revoked": "danger",
            }),
            BadgeField(name="environment", title="Environment", label_map={"live": "success", "sandbox": "warning"}),
            DateTimeField(name="access_until", title="Paid until"),
            BooleanField(name="auto_renews", title="Renews"),
        ],
        list_filter=["status", "environment", "provider"],
        search_fields=["external_id", "customer_id", "product_id", "account__owner_ref"],
        ordering=["-id"],
    )


@admin.register(Payment)
class PaymentAdmin(ReadOnlyAdmin):
    config = AdminConfig(
        model=Payment,
        select_related=["account", "account__owner"],
        list_display=["id", "account", "amount", "currency", "status", "amount_refunded", "disputed", "reference_kind", "reference_id", "environment", "created_at"],
        display_fields=[
            TextField(name="id", title="Payment", monospace=True, truncate=16),
            TextField(name="amount", title="Amount (minor)"),
            TextField(name="amount_refunded", title="Refunded (minor)"),
            BadgeField(name="status", title="Status", label_map={
                "pending": "secondary", "processing": "warning", "requires_action": "warning", "succeeded": "success",
                "refunded": "info", "cancelled": "secondary", "mismatch": "danger",
            }),
            BadgeField(name="environment", title="Environment", label_map={"live": "success", "sandbox": "warning"}),
            BooleanField(name="disputed", title="Disputed"),
            DateTimeField(name="created_at", title="Created", show_relative=True),
        ],
        list_filter=["status", "disputed", "environment", "provider"],
        search_fields=["id", "external_id", "reference_id", "account__owner_ref"],
        ordering=["-created_at"],
    )


@admin.register(ProviderEvent)
class ProviderEventAdmin(ReadOnlyAdmin):
    config = AdminConfig(
        model=ProviderEvent,
        list_display=["event_id", "event_type", "subject_id", "environment", "received_at", "processed_at", "attempts", "error"],
        display_fields=[
            TextField(name="event_id", title="Event", monospace=True, truncate=32),
            TextField(name="subject_id", title="About", monospace=True, truncate=32),
            DateTimeField(name="received_at", title="Received", show_relative=True),
            DateTimeField(name="processed_at", title="Done", show_relative=True),
            TextField(name="error", title="Error", truncate=48),
        ],
        list_filter=["topic", "environment", "provider", "event_type"],
        search_fields=["event_id", "subject_id"],
        ordering=["-received_at"],
    )


@admin.register(BillingAccount)
class BillingAccountAdmin(ReadOnlyAdmin):
    config = AdminConfig(
        model=BillingAccount,
        select_related=["owner"],
        list_display=["id", "owner", "owner_ref", "token", "created_at"],
        display_fields=[
            TextField(name="token", title="Token at the payer", monospace=True),
            DateTimeField(name="created_at", title="Created", show_relative=True),
        ],
        search_fields=["owner_ref", "token", "customers__external_id"],
        ordering=["-id"],
    )


@admin.register(ProviderCustomer)
class ProviderCustomerAdmin(ReadOnlyAdmin):
    config = AdminConfig(
        model=ProviderCustomer, select_related=["account", "account__owner"],
        list_display=["external_id", "account", "provider", "environment", "created_at"],
        search_fields=["external_id", "account__owner_ref"], ordering=["-id"],
    )


@admin.register(OpenCheckout)
class OpenCheckoutAdmin(ReadOnlyAdmin):
    config = AdminConfig(
        model=OpenCheckout, select_related=["account", "account__owner"],
        list_display=["account", "page_id", "provider", "environment", "claimed_at"],
        search_fields=["page_id", "account__owner_ref"], ordering=["-id"],
    )
