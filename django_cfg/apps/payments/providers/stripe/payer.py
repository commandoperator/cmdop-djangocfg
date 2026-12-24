"""Stripe in the words of `contract.py`."""

from __future__ import annotations

import json
import logging
from collections.abc import Iterator
from dataclasses import replace
from datetime import datetime, timezone

from ...config import get_payments_config
from ...contract import (
    BadSignature,
    ChargeSession,
    ChargeState,
    ChargeStatus,
    Environment,
    InboundEvent,
    Invoice,
    Mark,
    Page,
    PageRequest,
    PageStatus,
    PayerError,
    PayerNotConfigured,
    SubscriptionState,
    SubscriptionStatus,
    Topic,
)
from .client import is_missing, is_missing_customer, key, plain, stripe_api

logger = logging.getLogger(__name__)

INSTALLATION, ACCOUNT, PAYMENT = "cfg_installation", "cfg_account", "cfg_payment"

STATUS = {
    "active": SubscriptionStatus.ACTIVE,
    "trialing": SubscriptionStatus.ACTIVE,
    "past_due": SubscriptionStatus.GRACE,
    "unpaid": SubscriptionStatus.ON_HOLD,
    "paused": SubscriptionStatus.ON_HOLD,
    "canceled": SubscriptionStatus.ENDED,
    "incomplete_expired": SubscriptionStatus.ENDED,
    "incomplete": SubscriptionStatus.INCOMPLETE,
}
CHARGE_STATUS = {
    "requires_payment_method": ChargeStatus.PENDING,
    "requires_confirmation": ChargeStatus.PENDING,
    "requires_action": ChargeStatus.REQUIRES_ACTION,
    "requires_capture": ChargeStatus.REQUIRES_ACTION,
    "processing": ChargeStatus.PROCESSING,
    "succeeded": ChargeStatus.SUCCEEDED,
    "canceled": ChargeStatus.CANCELLED,
}
#: The money is ours: won, or only a question of the bank so far.
DISPUTE_WITHOUT_LOSS = frozenset({"won", "warning_needs_response", "warning_under_review", "warning_closed", "prevented"})
PAGE_STATUS = {"open": PageStatus.OPEN, "complete": PageStatus.PAID, "expired": PageStatus.CLOSED}

#: What to switch on for the endpoint in Stripe; `payments_listen` and `payments_doctor` read this list.
EVENTS = (
    "checkout.session.completed",
    "customer.subscription.created",
    "customer.subscription.updated",
    "customer.subscription.deleted",
    "customer.subscription.paused",
    "customer.subscription.resumed",
    "invoice.paid",
    "invoice.payment_failed",
    "invoice.payment_action_required",
    "payment_intent.succeeded",
    "payment_intent.processing",
    "payment_intent.payment_failed",
    "payment_intent.canceled",
    "charge.refunded",
    "charge.dispute.created",
    "charge.dispute.closed",
    "refund.failed",
)


class StripePayer:
    name = "stripe"

    @property
    def environment(self) -> str:
        return Environment.LIVE if key().startswith(("sk_live_", "rk_live_")) else Environment.SANDBOX

    # --- events ---

    def read_event(self, body: bytes, headers) -> InboundEvent:
        import stripe

        secrets = get_payments_config().stripe.webhook_secrets
        if not secrets:
            raise PayerNotConfigured("STRIPE__WEBHOOK_SECRET is empty")
        signature = headers.get("Stripe-Signature", "")
        for secret in secrets:
            try:
                stripe.WebhookSignature.verify_header(body.decode("utf-8"), signature, secret, stripe.Webhook.DEFAULT_TOLERANCE)
                break
            except (stripe.SignatureVerificationError, UnicodeDecodeError):
                continue
        else:
            raise BadSignature("no webhook secret matches this signature")
        event = json.loads(body)
        topic, subject = _subject(event["type"], event["data"]["object"])
        return InboundEvent(
            event_id=event["id"], event_type=event["type"], topic=topic, subject_id=subject,
            environment=Environment.LIVE if event.get("livemode") else Environment.SANDBOX,
        )

    # --- one-time charges ---

    def begin_charge(self, *, payment_id, amount, currency, mark, customer_id, idempotency_key) -> ChargeSession:
        params = {
            "amount": amount, "currency": currency, "automatic_payment_methods": {"enabled": True},
            "metadata": {**_marks(mark), PAYMENT: payment_id},
        }
        if customer_id:
            params["customer"] = customer_id
        try:
            with stripe_api() as api:
                intent = plain(api.payment_intents.create(params, {"idempotency_key": idempotency_key}))
        except PayerError as error:
            if not (customer_id and is_missing_customer(error)):
                raise
            return self.begin_charge(
                payment_id=payment_id, amount=amount, currency=currency, mark=mark, customer_id="",
                idempotency_key=f"{idempotency_key}-anew",
            )
        return ChargeSession(external_id=intent["id"], client_secret=intent["client_secret"])

    def charge(self, external_id: str) -> ChargeState | None:
        try:
            with stripe_api() as api:
                intent = plain(api.payment_intents.retrieve(external_id, {"expand": ["latest_charge"]}))
                # `disputed` on a charge stays true for good, also when the dispute was won.
                disputed = bool((intent.get("latest_charge") or {}).get("disputed")) and any(
                    plain(item)["status"] not in DISPUTE_WITHOUT_LOSS
                    for item in api.disputes.list({"payment_intent": external_id}).auto_paging_iter()
                )
        except PayerError as error:
            if is_missing(error):
                return None
            raise
        charge = intent.get("latest_charge") or {}
        metadata = intent.get("metadata") or {}
        return ChargeState(
            external_id=intent["id"], environment=_environment(intent), status=CHARGE_STATUS.get(intent["status"], ChargeStatus.PENDING),
            amount=intent.get("amount_received") or intent["amount"], currency=intent["currency"],
            amount_refunded=charge.get("amount_refunded") or 0, disputed=disputed,
            payment_id=metadata.get(PAYMENT, ""), mark=_mark(metadata), client_secret=intent.get("client_secret") or "",
        )

    def cancel_charge(self, external_id: str) -> None:
        with stripe_api() as api:
            api.payment_intents.cancel(external_id)

    def refund(self, external_id: str, *, amount: int | None, idempotency_key: str) -> None:
        params: dict = {"payment_intent": external_id}
        if amount is not None:
            params["amount"] = amount
        with stripe_api() as api:
            api.refunds.create(params, {"idempotency_key": idempotency_key})

    # --- subscriptions ---

    def subscription(self, external_id: str) -> SubscriptionState | None:
        try:
            with stripe_api() as api:
                return _state(plain(api.subscriptions.retrieve(external_id)))
        except PayerError as error:
            if is_missing(error):
                return None
            raise

    def subscriptions(self, installation: str) -> Iterator[SubscriptionState]:
        with stripe_api() as api:  # without a status Stripe lists everything that is not canceled
            for item in api.subscriptions.list({"limit": 100}).auto_paging_iter():
                state = _state(plain(item))
                if state.mark and state.mark.installation == installation and state.status != SubscriptionStatus.ENDED:
                    yield state

    def open_page(self, request: PageRequest, *, idempotency_key: str) -> Page:
        marks = _marks(request.mark)
        details: dict = {"metadata": marks}
        if request.trial_days:
            details["trial_period_days"] = request.trial_days
        params: dict = {
            "mode": "subscription", "line_items": [{"price": request.product_id, "quantity": request.quantity}],
            "success_url": request.success_url, "cancel_url": request.cancel_url,
            "client_reference_id": request.mark.account_token, "metadata": marks, "subscription_data": details,
        }
        if request.customer_id:
            params["customer"] = request.customer_id
        elif request.email:
            params["customer_email"] = request.email
        try:
            with stripe_api() as api:
                return _page(plain(api.checkout.sessions.create(params, {"idempotency_key": idempotency_key})))
        except PayerError as error:
            if not (request.customer_id and is_missing_customer(error)):
                raise
            return self.open_page(replace(request, customer_id=""), idempotency_key=f"{idempotency_key}-anew")

    def page(self, page_id: str) -> Page | None:
        try:
            with stripe_api() as api:
                return _page(plain(api.checkout.sessions.retrieve(page_id)))
        except PayerError as error:
            if is_missing(error):
                return None
            raise

    def close_page(self, page_id: str) -> None:
        with stripe_api() as api:
            api.checkout.sessions.expire(page_id)

    def change_product(self, external_id: str, *, product_id: str, quantity: int) -> None:
        with stripe_api() as api:
            items = plain(api.subscriptions.retrieve(external_id))["items"]["data"]
            if len(items) != 1:
                raise PayerError(f"subscription {external_id} has {len(items)} products; change it in Stripe")
            api.subscriptions.update(external_id, {
                "items": [{"id": items[0]["id"], "price": product_id, "quantity": quantity}],
                "proration_behavior": "create_prorations",
            })

    def end_subscription(self, external_id: str, *, at_period_end: bool) -> None:
        with stripe_api() as api:
            if at_period_end:
                api.subscriptions.update(external_id, {"cancel_at_period_end": True})
            else:
                api.subscriptions.cancel(external_id)

    def portal_url(self, customer_id: str, *, return_url: str) -> str:
        with stripe_api() as api:
            return plain(api.billing_portal.sessions.create({"customer": customer_id, "return_url": return_url}))["url"]

    def invoices(self, customer_id: str, *, limit: int) -> list[Invoice]:
        with stripe_api() as api:
            rows = plain(api.invoices.list({"customer": customer_id, "limit": min(limit, 100)}))["data"]
        return [
            Invoice(
                number=row.get("number") or "", created_at=_time(row["created"]), amount=row["total"], currency=row["currency"],
                status=row["status"], url=row.get("hosted_invoice_url") or "",
            )
            for row in rows if row.get("status") != "draft"
        ]


# --- translation ----------------------------------------------------------------------------------------------------


def _subject(event_type: str, obj: dict) -> tuple[str | None, str]:
    """What an event is about: (topic, id). (None, "") when it is nothing of ours."""
    if event_type.startswith("customer.subscription."):
        return Topic.SUBSCRIPTION, obj["id"]
    if event_type.startswith("checkout.session."):
        found = _id(obj.get("subscription")) if obj.get("mode") == "subscription" else ""
        return (Topic.SUBSCRIPTION, found) if found else (None, "")
    if event_type.startswith("invoice."):
        details = (obj.get("parent") or {}).get("subscription_details") or {}
        found = _id(details.get("subscription")) or _id(obj.get("subscription"))  # the second: endpoints on an older API version
        return (Topic.SUBSCRIPTION, found) if found else (None, "")
    if event_type.startswith("payment_intent."):
        # Every invoice of a subscription makes one too; only those we began carry our mark.
        return (Topic.CHARGE, obj["id"]) if PAYMENT in (obj.get("metadata") or {}) else (None, "")
    if event_type.startswith(("charge.", "refund.")):
        found = _id(obj.get("payment_intent"))
        return (Topic.CHARGE, found) if found else (None, "")
    return None, ""


def _state(obj: dict) -> SubscriptionState:
    items = (obj.get("items") or {}).get("data") or []
    if len(items) != 1:
        logger.warning("payments: Stripe subscription %s has %s products; the first one counts", obj["id"], len(items))
    item = items[0] if items else {}
    status = STATUS.get(obj["status"], SubscriptionStatus.PENDING)
    until = obj.get("cancel_at") or item.get("current_period_end") or obj.get("current_period_end")
    ending = bool(obj.get("cancel_at_period_end") or obj.get("cancel_at"))
    return SubscriptionState(
        external_id=obj["id"], environment=_environment(obj), status=status, raw_status=obj["status"],
        product_id=_id(item.get("price")), quantity=item.get("quantity") or 1, customer_id=_id(obj.get("customer")),
        access_until=_time(until) if until else None, auto_renews=status != SubscriptionStatus.ENDED and not ending,
        mark=_mark(obj.get("metadata") or {}),
    )


def _page(obj: dict) -> Page:
    return Page(
        page_id=obj["id"], status=PAGE_STATUS.get(obj["status"], PageStatus.OPEN), url=obj.get("url") or "",
        subscription_id=_id(obj.get("subscription")),
    )


def _marks(mark: Mark) -> dict[str, str]:
    return {INSTALLATION: mark.installation, ACCOUNT: mark.account_token}


def _mark(metadata: dict) -> Mark | None:
    if not metadata.get(INSTALLATION):
        return None
    return Mark(installation=metadata[INSTALLATION], account_token=metadata.get(ACCOUNT, ""))


def _environment(obj: dict) -> str:
    return Environment.LIVE if obj.get("livemode") else Environment.SANDBOX


def _id(value) -> str:
    """Stripe answers an id, or the object itself when it was expanded."""
    return (value.get("id") if isinstance(value, dict) else value) or ""


def _time(seconds: int) -> datetime:
    return datetime.fromtimestamp(seconds, tz=timezone.utc)
