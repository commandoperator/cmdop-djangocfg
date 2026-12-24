"""What a payer (Stripe, later Apple and Google) can do for us, and what it answers. Plain values: no models, no SDK.

A payer translates. It keeps no facts, never touches the database and never decides what somebody gets. Everything the
domains know about a payment or a subscription comes from asking the payer for its state as it is now; an event only says
that asking is worth it, so the order in which events arrive does not matter.
"""

from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass, field
from datetime import datetime
from typing import Protocol, runtime_checkable

from django.db.models import TextChoices


class Environment(TextChoices):
    LIVE = "live", "Live"
    SANDBOX = "sandbox", "Sandbox"


class Topic(TextChoices):
    """What an event is about. `gateway.events` hands each topic to one domain by a table in code."""

    CHARGE = "charge", "Charge"
    SUBSCRIPTION = "subscription", "Subscription"


class SubscriptionStatus(TextChoices):
    INCOMPLETE = "incomplete", "Incomplete"  # begun, the first payment never went through
    PENDING = "pending", "Pending"  # the payer has not decided yet
    ACTIVE = "active", "Active"
    GRACE = "grace", "Grace"  # a payment failed, the payer still tries
    ON_HOLD = "on_hold", "On hold"  # not paid, can come back
    ENDED = "ended", "Ended"
    REVOKED = "revoked", "Revoked"  # taken back, usually with a refund


#: These keep what was bought. The host never repeats this list: it gets only the subscriptions that count.
GRANTING = frozenset({SubscriptionStatus.ACTIVE, SubscriptionStatus.GRACE})
#: Nothing more will be charged. Only these let the same person buy again.
FINAL = frozenset({SubscriptionStatus.ENDED, SubscriptionStatus.REVOKED})


class ChargeStatus(TextChoices):
    PENDING = "pending", "Pending"
    PROCESSING = "processing", "Processing"
    REQUIRES_ACTION = "requires_action", "Requires action"
    SUCCEEDED = "succeeded", "Succeeded"
    CANCELLED = "cancelled", "Cancelled"


class PageStatus(TextChoices):
    OPEN = "open", "Open"
    PAID = "paid", "Paid"
    CLOSED = "closed", "Closed"


@dataclass(frozen=True)
class Mark:
    """Our own mark on an object at the payer: which installation made it, and for which billing account."""

    installation: str
    account_token: str


@dataclass(frozen=True)
class InboundEvent:
    """A verified event, reduced to what matters: what happened to which object."""

    event_id: str
    event_type: str  # the payer's own word
    environment: str
    topic: str | None  # None: nothing of ours, answer 200 and forget it
    subject_id: str = ""


@dataclass(frozen=True)
class SubscriptionState:
    """A subscription as the payer sees it now."""

    external_id: str
    environment: str
    status: str
    raw_status: str
    product_id: str
    customer_id: str = ""
    quantity: int = 1
    access_until: datetime | None = None
    auto_renews: bool = False
    planned_product_id: str = ""
    planned_at: datetime | None = None
    mark: Mark | None = None


@dataclass(frozen=True)
class ChargeState:
    """A one-time charge as the payer sees it now. Amounts are minor units."""

    external_id: str
    environment: str
    status: str
    amount: int
    currency: str
    amount_refunded: int = 0
    disputed: bool = False  # the money is held or lost now; a dispute that was won is none
    payment_id: str = ""  # our id, from the mark; finds the row before the payer's id is saved
    mark: Mark | None = None
    client_secret: str = field(default="", repr=False)


@dataclass(frozen=True)
class ChargeSession:
    """A charge begun at the payer: what the browser needs to finish it."""

    external_id: str
    client_secret: str = field(repr=False)


@dataclass(frozen=True)
class PageRequest:
    """A payment page for a new subscription."""

    product_id: str
    quantity: int
    success_url: str
    cancel_url: str
    mark: Mark
    customer_id: str = ""
    email: str = ""
    trial_days: int | None = None


@dataclass(frozen=True)
class Page:
    page_id: str
    status: str
    url: str = ""
    subscription_id: str = ""  # set once it is paid


@dataclass(frozen=True)
class Invoice:
    number: str
    created_at: datetime
    amount: int
    currency: str
    status: str
    url: str


class PayerError(Exception):
    """The payer refused or did not answer. Safe to show in a log: never holds a key, a payload or the payer's own text."""

    def __init__(self, message: str, *, code: str = "", param: str = "") -> None:
        super().__init__(message)
        self.code, self.param = code, param  # the payer's words for what is wrong, and with which argument


class PayerNotConfigured(PayerError):
    """No key or no webhook secret."""


class BadSignature(PayerError):
    """The event was not signed by the payer."""


class Payer(Protocol):
    """Every payer. What it can do beside this is said by the protocols below."""

    name: str

    @property
    def environment(self) -> str: ...

    def read_event(self, body: bytes, headers) -> InboundEvent:
        """Verify and reduce. Raises `BadSignature`, or `PayerNotConfigured` without a secret."""
        ...


@runtime_checkable
class Charges(Protocol):
    def begin_charge(
        self, *, payment_id: str, amount: int, currency: str, mark: Mark, customer_id: str, idempotency_key: str,
    ) -> ChargeSession: ...

    def charge(self, external_id: str) -> ChargeState | None:
        """The state now; None when the payer does not know it."""
        ...

    def cancel_charge(self, external_id: str) -> None:
        """After this it can no longer be paid. Raises `PayerError` when it is too late."""
        ...

    def refund(self, external_id: str, *, amount: int | None, idempotency_key: str) -> None: ...


@runtime_checkable
class Subscriptions(Protocol):
    def subscription(self, external_id: str) -> SubscriptionState | None:
        """The state now; None when the payer does not know it."""
        ...

    def subscriptions(self, installation: str) -> Iterator[SubscriptionState]:
        """Every subscription at the payer with our mark that is not final: what the daily comparison starts from."""
        ...

    def open_page(self, request: PageRequest, *, idempotency_key: str) -> Page: ...

    def page(self, page_id: str) -> Page | None: ...

    def close_page(self, page_id: str) -> None:
        """Raises `PayerError` when it is no longer open."""
        ...

    def change_product(self, external_id: str, *, product_id: str, quantity: int) -> None: ...

    def end_subscription(self, external_id: str, *, at_period_end: bool) -> None: ...

    def portal_url(self, customer_id: str, *, return_url: str) -> str: ...

    def invoices(self, customer_id: str, *, limit: int) -> list[Invoice]: ...
