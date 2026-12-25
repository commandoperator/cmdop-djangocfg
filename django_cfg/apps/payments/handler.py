"""The one class a host writes: what a code costs, and what an owner who pays gets."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from .charges.models import Payment
    from .subscriptions.models import Subscription


_NO_CENTS = frozenset("bif clp djf gnf jpy kmf krw mga pyg rwf vnd vuv xaf xof xpf".split())
_THOUSANDTHS = frozenset("bhd jod kwd omr tnd".split())


def minor_units(amount: Decimal, currency: str) -> int:
    """A price kept as a Decimal (49.00) in the units of `ChargeOffer.amount` (4900)."""
    code = currency.lower()
    factor = 1 if code in _NO_CENTS else 1000 if code in _THOUSANDTHS else 100
    return int((amount * factor).quantize(Decimal(1), rounding=ROUND_HALF_UP))


class UnknownOffer(Exception):
    """There is nothing to buy under this code, for this owner."""


@dataclass(frozen=True)
class SubscriptionOffer:
    """A subscription, by the payer's price (Stripe: `price_...`)."""

    product_id: str
    quantity: int = 1
    trial_days: int | None = None


@dataclass(frozen=True)
class ChargeOffer:
    """A one-time charge. `amount` is minor units (cents), from your own prices, never from the request."""

    amount: int
    currency: str = ""
    reference_kind: str = ""
    reference_id: str = ""


class PaymentsHandler:
    """Subclass it and name it in `PaymentsConfig(handler=...)`.

    The `sync_` and `payment_` methods run inside the transaction that records the payment: write to your own tables,
    call no network. If one raises, nothing is recorded as done and the payer's event is tried again, so what was paid
    and what was given cannot part. Each must stand being called twice with the same facts.
    """

    def owner(self, request) -> Any:
        """Who pays, for a signed-in request. Check here that this person may buy for that owner. None: nobody, 403.

        An account that several people share (a store's reviewer) is refused here too, if it must not buy or see invoices.
        """
        from .gateway.accounts import owner_is_user

        if not owner_is_user():
            raise NotImplementedError("owner_model is not the user model: say in PaymentsHandler.owner(request) who pays")
        return request.user

    def offer(self, owner, code: str) -> SubscriptionOffer | ChargeOffer:
        """What `code` costs for this owner. The browser sends only the code."""
        raise UnknownOffer(code)

    def sync_subscriptions(self, owner, live: Sequence[Subscription]) -> None:
        """Give the owner exactly what these subscriptions buy: all that count now, oldest
        first, or none. This is the whole list, not a change: with an empty one the owner has bought nothing."""

    def payment_succeeded(self, payment: Payment) -> None:
        """A one-time charge is paid. Called once for a payment."""

    def payment_adjusted(self, payment: Payment) -> None:
        """`payment.amount_refunded` or `payment.disputed` changed after it was paid, in either direction: a dispute can
        be won, and a refund can fail. Decide by both what the owner keeps."""

    def allows_sandbox(self, owner) -> bool:
        """True for the accounts of a trial or a store's reviewer: their test payments count on a live installation."""
        return False

    def owner_is_gone(self, owner) -> bool:
        """An owner who must pay nothing more. Default: a soft-deleted one (`deleted_at`)."""
        return getattr(owner, "deleted_at", None) is not None

    def email(self, owner) -> str:
        """Filled in on the payer's page for a first purchase."""
        return getattr(owner, "email", "") or ""
