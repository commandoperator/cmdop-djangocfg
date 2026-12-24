"""Everything that happens to a one-time charge. Views, jobs, commands and events all come here."""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass, field
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from ..config import get_handler, get_payments_config
from ..contract import Charges, ChargeState, ChargeStatus, Payer, PayerError
from ..gateway import accounts
from ..gateway.payers import counts_here, get_payer
from ..handler import ChargeOffer
from ..signals import payment_changed
from .models import Payment

logger = logging.getLogger(__name__)

TRIES = 5
#: Longer than one request can be busy with the payer.
BEGINNING = timedelta(minutes=2)


class ChargeRefused(Exception):
    """The charge cannot begin. `code` is for the client, the text for a person."""

    code = "refused"


class AlreadyPaid(ChargeRefused):
    code = "already_paid"


class ChargeInProgress(ChargeRefused):
    code = "in_progress"


class RefundRefused(Exception):
    """This payment cannot give back that much."""


@dataclass(frozen=True)
class Begun:
    payment: Payment
    client_secret: str = field(repr=False)


# --- beginning ------------------------------------------------------------------------------------------------------


def begin_charge(owner, offer: ChargeOffer, *, created_by=None, payer: Payer | None = None) -> Begun:
    """Begin a charge of the offer's amount; the browser finishes it with the secret.

    With a reference, there is one payable charge for it at a time: asking again answers the same one, and a new price
    first cancels the old.
    """
    if get_handler().owner_is_gone(owner):
        raise ChargeRefused("This account is closed.")
    if offer.amount <= 0:
        raise ValueError("a charge needs a positive amount")
    payer = payer or get_payer()
    charges = _charges(payer)
    account = accounts.account_for(owner)
    currency = (offer.currency or get_payments_config().default_currency).lower()

    payment = _payment_for(account, offer, currency, payer, created_by)
    if payment.external_id:
        state = charges.charge(payment.external_id)
        payment = refresh(payer, payment.external_id) or payment
        if payment.status in (Payment.Status.SUCCEEDED, Payment.Status.MISMATCH):
            raise AlreadyPaid("This is already paid.")
        if payment.status == Payment.Status.PROCESSING:
            raise ChargeInProgress("The payment is being processed.")
        if payment.status in Payment.OPEN:
            if (payment.amount, payment.currency) == (offer.amount, currency):
                return Begun(payment, state.client_secret)
            charges.cancel_charge(payment.external_id)  # raises when it was paid in this moment
            refresh(payer, payment.external_id)
        return begin_charge(owner, offer, created_by=created_by, payer=payer)

    try:
        session = charges.begin_charge(
            payment_id=str(payment.pk), amount=payment.amount, currency=payment.currency, mark=accounts.mark_for(account),
            customer_id=accounts.customer_id(account, payer.name, payer.environment), idempotency_key=f"charge-{payment.pk}",
        )
    except PayerError:
        # Nobody has a secret of it, so nobody can pay it. A payer repeats its answer, also a failed one, for the same
        # key: the next try needs a row and a key of its own.
        _give_up(payment)
        raise
    Payment.objects.filter(pk=payment.pk, external_id="", status__in=Payment.OPEN).update(external_id=session.external_id)
    payment.refresh_from_db()
    if payment.external_id != session.external_id:
        charges.cancel_charge(session.external_id)  # another request gave this row up while we waited; nobody saw the secret
        raise ChargeInProgress("The payment is being prepared.")
    return Begun(payment, session.client_secret)


def _payment_for(account, offer: ChargeOffer, currency: str, payer: Payer, created_by) -> Payment:
    with transaction.atomic():
        accounts.lock(account.pk)
        if offer.reference_id:
            same = Payment.objects.filter(
                account=account, reference_kind=offer.reference_kind, reference_id=offer.reference_id, environment=payer.environment,
            )
            if same.filter(status__in=(Payment.Status.SUCCEEDED, Payment.Status.MISMATCH)).exists():
                raise AlreadyPaid("This is already paid.")
            begun = same.filter(status__in=Payment.OPEN, provider=payer.name).first()
            if begun and (begun.external_id or (begun.amount, begun.currency) == (offer.amount, currency)):
                return begun
            if begun:  # another price, and a request may be at the payer with the old one right now
                if begun.created_at > timezone.now() - BEGINNING:
                    raise ChargeInProgress("The payment is being prepared.")
                _give_up(begun)
        return Payment.objects.create(
            account=account, created_by=created_by, provider=payer.name, environment=payer.environment, amount=offer.amount,
            currency=currency, reference_kind=offer.reference_kind, reference_id=offer.reference_id,
        )


def _give_up(payment: Payment) -> None:
    """Close a row that has no charge at the payer. A request that is still busy with it will find out and cancel its own."""
    Payment.objects.filter(pk=payment.pk, external_id="", status__in=Payment.OPEN).update(status=Payment.Status.CANCELLED)


# --- recording ------------------------------------------------------------------------------------------------------


def refresh(payer: Payer, external_id: str) -> Payment | None:
    """Ask the payer about a charge and record the answer. None: it is not ours."""
    for _ in range(TRIES):
        seen = dict(
            Payment.objects.filter(provider=payer.name, environment=payer.environment).filter(
                external_id=external_id,
            ).values_list("pk", "version")
        )
        state = _charges(payer).charge(external_id)
        if state is None:
            if seen:
                raise PayerError(f"{payer.name} does not know our charge {external_id}")
            return None
        payment_id = next(iter(seen), None) or _marked(state)
        if payment_id is None:
            return None
        version = seen.get(payment_id)
        if version is None:  # the event was faster than the request that began the charge
            version = Payment.objects.filter(pk=payment_id).values_list("version", flat=True).first()
            if version is None:
                logger.error("payments: charge %s (%s) names payment %s, which does not exist", external_id, state.status, payment_id)
                return None
            state = _charges(payer).charge(external_id) or state
        saved = _record(payment_id, state, version)
        if saved:
            return saved
    raise PayerError(f"charge {external_id} kept changing while we asked about it")


def _marked(state: ChargeState) -> uuid.UUID | None:
    if not accounts.is_ours(state.mark) or not state.payment_id:
        return None
    try:
        return uuid.UUID(state.payment_id)
    except ValueError:
        return None


def _record(payment_id: uuid.UUID, state: ChargeState, seen: int) -> Payment | None:
    with transaction.atomic():
        payment = Payment.objects.select_for_update(of=("self",)).select_related("account").get(pk=payment_id)
        previous, refunded_before, disputed_before = payment.status, payment.amount_refunded, payment.disputed
        status = _status(payment, state)
        same = (previous, refunded_before, disputed_before) == (status, state.amount_refunded, state.disputed)
        if payment.version != seen and not same:
            return None  # somebody wrote another answer since we asked: ours may be the older one
        payment.external_id, payment.status = state.external_id, status
        payment.amount_refunded, payment.disputed = state.amount_refunded, state.disputed
        payment.version += 1
        payment.save()
        _give(payment, adjusted=(state.amount_refunded, state.disputed) != (refunded_before, disputed_before))
        if payment.status != previous:
            transaction.on_commit(
                lambda: payment_changed.send_robust(Payment, payment=payment, previous_status=previous), robust=True,
            )
    return payment


def _status(payment: Payment, state: ChargeState) -> str:
    if state.status != ChargeStatus.SUCCEEDED:
        return state.status
    if (state.amount, state.currency.lower()) != (payment.amount, payment.currency):
        logger.error(
            "payments: payment %s is paid with %s %s instead of %s %s: nothing is given",
            payment.pk, state.amount, state.currency, payment.amount, payment.currency,
        )
        return Payment.Status.MISMATCH
    return Payment.Status.REFUNDED if state.amount_refunded >= state.amount else Payment.Status.SUCCEEDED


def _give(payment: Payment, *, adjusted: bool) -> None:
    owner, handler = payment.owner, get_handler()
    if not counts_here(payment.environment, owner, handler):
        return
    if payment.status == Payment.Status.SUCCEEDED and payment.fulfilled_at is None:
        if owner is None:
            logger.error("payments: payment %s is paid, but its owner is deleted: nothing is given", payment.pk)
            return
        handler.payment_succeeded(payment)
        payment.fulfilled_at = timezone.now()
        payment.save(update_fields=["fulfilled_at"])
        # What was given back before this moment is on the payment already.
        adjusted = payment.amount_refunded > 0 or payment.disputed
    if adjusted and payment.fulfilled_at:
        handler.payment_adjusted(payment)


# --- giving back ----------------------------------------------------------------------------------------------------


def refund(payment: Payment, amount: int | None = None) -> Payment:
    """Give money back, all that is left by default. The payer decides; we record what it then says."""
    left = payment.amount - payment.amount_refunded
    if payment.status not in (Payment.Status.SUCCEEDED, Payment.Status.MISMATCH):
        raise RefundRefused(f"Payment {payment.pk} is {payment.status}: there is nothing to give back.")
    if amount is not None and not 0 < amount <= left:
        raise RefundRefused(f"Payment {payment.pk} can give back at most {left}.")
    payer = _payer_of(payment)
    _charges(payer).refund(
        payment.external_id, amount=amount,
        # The same request twice is one refund; the next partial one starts from another sum. After a failure the payer may
        # repeat that answer for a day. That is on purpose: a new key could give the money back twice.
        idempotency_key=f"refund-{payment.pk}-{payment.amount_refunded}-{amount or 'rest'}",
    )
    return refresh(payer, payment.external_id) or payment


# --- jobs -----------------------------------------------------------------------------------------------------------


def cancel_for_gone_owners() -> int:
    """A page left open must not take money from somebody who is gone."""
    handler, payer, cancelled = get_handler(), get_payer(), 0
    if not isinstance(payer, Charges):
        return 0
    rows = Payment.objects.filter(
        provider=payer.name, environment=payer.environment, status__in=(Payment.Status.PENDING, Payment.Status.REQUIRES_ACTION),
    ).select_related("account__owner")
    for payment in rows.iterator():
        if not accounts.is_gone(payment.account, handler):
            continue
        try:
            if payment.external_id:
                payer.cancel_charge(payment.external_id)
                refresh(payer, payment.external_id)
            else:
                _give_up(payment)
            cancelled += 1
        except Exception:
            logger.exception("payments: payment %s of a deleted owner is NOT cancelled yet and can still be paid", payment.pk)
    return cancelled


def paid_but_not_given():
    """Payments that count here and gave nothing. There should be none."""
    return Payment.objects.filter(
        environment=get_payments_config().grant_environment, fulfilled_at=None,
        status__in=(Payment.Status.SUCCEEDED, Payment.Status.MISMATCH),
    )


def compare_with_payer(*, older_than: timedelta = timedelta(hours=1), within: timedelta = timedelta(days=30)) -> int:
    """Ask about the charges of the last month that can still move, paid ones too: a refund or a dispute is told by an
    event as well. Answers how many events had been lost."""
    payer = get_payer()
    if not isinstance(payer, Charges):
        return 0
    now, moved = timezone.now(), 0
    rows = Payment.objects.filter(
        provider=payer.name, environment=payer.environment, status__in=(*Payment.OPEN, Payment.Status.SUCCEEDED),
        created_at__lt=now - older_than, created_at__gt=now - within,
    ).exclude(external_id="")
    for payment in rows.iterator():
        try:
            fresh = refresh(payer, payment.external_id)
        except Exception:
            logger.exception("payments: could not compare payment %s", payment.pk)
            continue
        if fresh and any(getattr(fresh, name) != getattr(payment, name) for name in ("status", "amount_refunded", "disputed")):
            logger.error("payments: payment %s was %s here and is %s; repaired. An event was lost", payment.pk, payment.status, fresh.status)
            moved += 1
    return moved


def _payer_of(payment: Payment) -> Payer:
    payer = get_payer(payment.provider)
    if payer.environment != payment.environment:
        raise PayerError(f"payment {payment.pk} is {payment.environment}, our key is {payer.environment}")
    return payer


def _charges(payer: Payer) -> Charges:
    if not isinstance(payer, Charges):
        raise PayerError(f"{payer.name} takes no one-time charges")
    return payer
