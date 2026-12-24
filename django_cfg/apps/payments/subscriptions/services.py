"""Everything that happens to a subscription. Views, jobs, commands and events all come here.

Rules that hold throughout:
- the payer is asked outside a transaction, and its answer is written only if nobody wrote since we asked;
- the owner gets a full list of what counts now, inside the transaction that records it.
"""

from __future__ import annotations

import logging
import uuid
from collections.abc import Iterable
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from ..config import get_handler, get_installation, get_payments_config
from ..contract import (
    FINAL,
    GRANTING,
    Invoice,
    PageRequest,
    PageStatus,
    Payer,
    PayerError,
    Subscriptions,
    SubscriptionState,
    SubscriptionStatus,
)
from ..gateway import accounts
from ..gateway.models import BillingAccount
from ..gateway.payers import counts_here, get_payer
from ..handler import PaymentsHandler, SubscriptionOffer
from ..signals import subscription_changed
from .models import OpenCheckout, Subscription

logger = logging.getLogger(__name__)

#: How often the payer is asked again when somebody else wrote in between.
TRIES = 5
#: A request that opens a page makes a few calls of at most ten seconds each. After this its claim is void.
CLAIM_FOR = timedelta(minutes=3)


class PurchaseRefused(Exception):
    """The purchase cannot begin. `code` is for the client, the text for a person."""

    code = "refused"


class AlreadySubscribed(PurchaseRefused):
    code = "already_subscribed"


class OnHold(PurchaseRefused):
    """An unpaid subscription waits. Paying it is the portal's work; a second one beside it would be paid twice."""

    code = "on_hold"


class InProgress(PurchaseRefused):
    code = "in_progress"


class NoCustomer(PurchaseRefused):
    """This owner has never bought anything from this payer."""

    code = "no_customer"


# --- recording ------------------------------------------------------------------------------------------------------


def refresh(payer: Payer, external_id: str) -> Subscription | None:
    """Ask the payer about a subscription and record the answer. None: it is not ours."""
    key = {"provider": payer.name, "environment": payer.environment, "external_id": external_id}
    for _ in range(TRIES):
        seen = Subscription.objects.filter(**key).values_list("version", flat=True).first()
        state = _subscriptions(payer).subscription(external_id)
        if state is None:
            # Never taken as "ended": a changed key would then end everybody's plan at once.
            if seen is not None:
                raise PayerError(f"{payer.name} does not know our subscription {external_id}")
            logger.warning("payments: %s sent an event about subscription %s, which it does not know", payer.name, external_id)
            return None
        saved, recorded = _record(payer.name, state, seen)
        if recorded:
            return saved
    raise PayerError(f"subscription {external_id} kept changing while we asked about it")


def _record(provider: str, state: SubscriptionState, seen: int | None) -> tuple[Subscription | None, bool]:
    """Write the state if the row still stands at version `seen`, or says the same. Answers (row, whether recorded).

    Every answer moves the version on, one that changes nothing too: it is newer than whatever was asked before it.
    """
    key = {"provider": provider, "environment": state.environment, "external_id": state.external_id}
    known = Subscription.objects.select_related("account").filter(**key).first()
    account = (
        accounts.by_mark(state.mark)
        or (known.account if known else None)
        or (None if accounts.is_foreign(state.mark) else accounts.by_customer(provider, state.environment, state.customer_id))
    )
    if account is None and known is None:
        if not accounts.is_ours(state.mark):
            logger.info("payments: %s subscription %s is not ours", provider, state.external_id)
            return None, True
        logger.error(
            "payments: subscription %s (%s) carries our mark, but account %s is unknown: it is paid and gives nothing",
            state.external_id, state.status, state.mark.account_token,
        )

    values = {
        "account": account, "customer_id": state.customer_id, "product_id": state.product_id, "quantity": state.quantity,
        "status": state.status, "raw_status": state.raw_status[:64], "access_until": state.access_until,
        "auto_renews": state.auto_renews, "planned_product_id": state.planned_product_id, "planned_at": state.planned_at,
    }
    with transaction.atomic():
        if account:
            account = accounts.lock(account.pk)
        row, created = Subscription.objects.select_for_update(of=("self",)).get_or_create(**key, defaults=values)
        if created:
            previous = ""
        elif row.version != seen and any(getattr(row, name) != value for name, value in values.items()):
            return row, False  # somebody wrote another answer since we asked: ours may be the older one
        else:
            previous = row.status
            for name, value in values.items():
                setattr(row, name, value)
            row.version += 1
            row.save()
        if account:
            accounts.remember_customer(account, provider, state.environment, state.customer_id)
            _give(account, became_live=row if row.is_granting and previous not in GRANTING else None)
        if previous != row.status:
            transaction.on_commit(
                lambda: subscription_changed.send_robust(Subscription, subscription=row, previous_status=previous), robust=True,
            )
    return row, True


def _give(account: BillingAccount, *, became_live: Subscription | None) -> None:
    """Hand the owner everything that counts now. The caller holds the account's lock."""
    owner = account.owner
    if owner is None:
        return
    handler = get_handler()
    live = _live(account, handler)
    if became_live in live and len(live) > 1:
        logger.error(
            "payments: account %s now pays %s subscriptions at once (%s); all are stored, somebody must end the extra one",
            account.pk, len(live), ", ".join(item.external_id for item in live),
        )
    handler.sync_subscriptions(owner, live)


def _live(account: BillingAccount, handler: PaymentsHandler) -> list[Subscription]:
    rows = account.subscriptions.filter(status__in=GRANTING).order_by("pk")
    return [row for row in rows if counts_here(row.environment, account.owner, handler)]


def live_subscriptions(owner) -> list[Subscription]:
    """What counts for this owner now, oldest first. Use this, not a filter on `status`: it knows about test payments."""
    account = BillingAccount.objects.filter(owner=owner).first()
    return _live(account, get_handler()) if account else []


def adopt(owner, external_id: str, *, payer: Payer | None = None) -> Subscription:
    """Take in a subscription that was sold before this application, or by other code. Safe to call again.

    Nothing is changed at the payer and nothing is copied from old tables: the payer is asked for the state. The owner is
    given what it buys, like after any event.
    """
    payer = payer or get_payer()
    state = _subscriptions(payer).subscription(external_id)
    if state is None:
        raise PayerError(f"{payer.name} does not know subscription {external_id} with this key")
    account = accounts.account_for(owner)
    holders = {
        "its mark": accounts.by_mark(state.mark),
        "its customer": accounts.by_customer(payer.name, state.environment, state.customer_id),
        "our record": next((row.account for row in Subscription.objects.select_related("account").filter(
            provider=payer.name, environment=state.environment, external_id=external_id)), None),
    }
    for why, holder in holders.items():
        if holder is not None and holder != account:
            raise ValueError(f"subscription {external_id} belongs to billing account {holder.pk} by {why}, not to {account.pk}")
    if accounts.is_foreign(state.mark):
        raise ValueError(f"subscription {external_id} carries the mark of another installation: {state.mark.installation}")
    accounts.remember_customer(account, payer.name, state.environment, state.customer_id)
    Subscription.objects.filter(provider=payer.name, environment=state.environment, external_id=external_id, account=None).update(account=account)
    saved = refresh(payer, external_id)
    if saved is None or saved.account_id != account.pk:
        raise PayerError(f"subscription {external_id} was not taken in")
    return saved


def sync_owner(owner) -> None:
    """Give the owner what they pay for once more: after a workspace was added, or your plans changed."""
    account = BillingAccount.objects.filter(owner=owner).first()
    if account:
        with transaction.atomic():
            _give(accounts.lock(account.pk), became_live=None)


# --- buying ---------------------------------------------------------------------------------------------------------


def _trial_days(account, payer: Payer, offer: SubscriptionOffer) -> int | None:
    """A trial is for the first subscription only: whoever let one end could otherwise start the next for nothing."""
    had_one = Subscription.objects.filter(account=account, provider=payer.name, environment=payer.environment).exists()
    return None if had_one else offer.trial_days


def start_checkout(owner, offer: SubscriptionOffer, *, payer: Payer | None = None) -> str:
    """Open a payment page and answer its address. Raises `PurchaseRefused`, or `PayerError` when the payer fails."""
    config, handler = get_payments_config(), get_handler()
    if not (config.success_url and config.cancel_url):
        raise PayerError("PaymentsConfig needs success_url and cancel_url to sell subscriptions")
    if handler.owner_is_gone(owner):
        raise PurchaseRefused("This account is closed.")
    payer = payer or get_payer()
    account = accounts.account_for(owner)

    claim, last_page = _claim(account, payer)
    try:
        if last_page:
            _close_last_page(payer, last_page)
            _refuse_second(account, payer)  # the page may have been paid a moment ago
        page = _subscriptions(payer).open_page(
            PageRequest(
                product_id=offer.product_id, quantity=offer.quantity, trial_days=_trial_days(account, payer, offer),
                success_url=config.success_url, cancel_url=config.cancel_url, mark=accounts.mark_for(account),
                customer_id=accounts.customer_id(account, payer.name, payer.environment), email=handler.email(owner),
            ),
            idempotency_key=str(claim),
        )
    except BaseException:
        _claims(account, payer).filter(claim=claim).update(claim=None, claimed_at=None)
        raise
    kept = _claims(account, payer).filter(claim=claim).update(page_id=page.page_id, claim=None, claimed_at=None)
    if not kept:  # we were so slow that another request took over; nobody has seen our page yet
        _subscriptions(payer).close_page(page.page_id)
        raise InProgress("Another payment page is being opened.")
    return page.url


def _claims(account: BillingAccount, payer: Payer):
    return OpenCheckout.objects.filter(account=account, provider=payer.name, environment=payer.environment)


def _claim(account: BillingAccount, payer: Payer) -> tuple[uuid.UUID, str]:
    """Become the one request that opens a page for this account. Answers the claim and the last page's id."""
    now, claim = timezone.now(), uuid.uuid4()
    with transaction.atomic():
        accounts.lock(account.pk)
        _refuse_second(account, payer)
        row, _ = OpenCheckout.objects.get_or_create(account=account, provider=payer.name, environment=payer.environment)
        if row.claim and row.claimed_at > now - CLAIM_FOR:
            raise InProgress("A payment page is being opened.")
        row.claim, row.claimed_at = claim, now
        row.save(update_fields=["claim", "claimed_at"])
    return claim, row.page_id


def _refuse_second(account: BillingAccount, payer: Payer) -> None:
    """Only an ended subscription lets the same owner buy again."""
    statuses = set(
        account.subscriptions.filter(environment=payer.environment).exclude(status__in=FINAL).values_list("status", flat=True)
    )
    if statuses & GRANTING:
        raise AlreadySubscribed("There is a live subscription already.")
    if SubscriptionStatus.ON_HOLD in statuses:
        raise OnHold("A subscription waits for its payment.")
    if statuses:
        raise InProgress("A payment is still being decided.")


def _close_last_page(payer: Payer, page_id: str) -> None:
    """After this the last page cannot be paid any more, or its subscription is recorded."""
    pages = _subscriptions(payer)
    page = pages.page(page_id)
    if page is not None and page.status == PageStatus.OPEN:
        try:
            pages.close_page(page_id)
        except PayerError:
            page = pages.page(page_id)  # paid in this very moment?
            if page is not None and page.status == PageStatus.OPEN:
                raise
        else:
            return
    if page is not None and page.status == PageStatus.PAID and page.subscription_id:
        if refresh(payer, page.subscription_id) is None:  # never sell again what is paid
            raise PayerError(f"page {page_id} is paid, but its subscription {page.subscription_id} is not recognised as ours")


# --- the owner's own actions ----------------------------------------------------------------------------------------


def change_subscription(subscription: Subscription, offer: SubscriptionOffer) -> Subscription | None:
    """Move a live subscription to another product; the payer settles the difference."""
    payer = _payer_of(subscription)
    _subscriptions(payer).change_product(subscription.external_id, product_id=offer.product_id, quantity=offer.quantity)
    return refresh(payer, subscription.external_id)


def end_subscription(subscription: Subscription, *, at_period_end: bool = True) -> Subscription | None:
    """End it at the payer. At the period's end the owner keeps what is paid; at once they lose it now."""
    payer = _payer_of(subscription)
    _subscriptions(payer).end_subscription(subscription.external_id, at_period_end=at_period_end)
    return refresh(payer, subscription.external_id)


def portal_url(owner, *, payer: Payer | None = None) -> str:
    """The payer's own page for cards, invoices and cancelling."""
    payer = payer or get_payer()
    config = get_payments_config()
    back = config.account_url or config.cancel_url
    if not back:
        raise PayerError("PaymentsConfig needs account_url to open the portal")
    return _subscriptions(payer).portal_url(_customer(owner, payer), return_url=back)


def invoices(owner, *, limit: int = 24, payer: Payer | None = None) -> list[Invoice]:
    payer = payer or get_payer()
    try:
        customer = _customer(owner, payer)
    except NoCustomer:
        return []
    return _subscriptions(payer).invoices(customer, limit=limit)


def _customer(owner, payer: Payer) -> str:
    account = BillingAccount.objects.filter(owner=owner).first()
    found = accounts.customer_id(account, payer.name, payer.environment) if account else ""
    if not found:
        raise NoCustomer("Nothing has been bought yet.")
    return found


# --- jobs -----------------------------------------------------------------------------------------------------------


def end_for_gone_owners() -> int:
    """End what owners who are gone still pay for. Tried at every run until the payer confirms."""
    handler, payer = get_handler(), _default()
    ended = 0
    if payer is None:
        return 0
    rows = Subscription.objects.filter(provider=payer.name, environment=payer.environment, account__isnull=False)
    for row in rows.exclude(status__in=FINAL).select_related("account__owner").iterator():
        if accounts.is_gone(row.account, handler):
            try:
                # Ask first: it may have ended there already, and ending it once more is an error.
                now = refresh(payer, row.external_id)
                if now is not None and not now.is_final:
                    now = end_subscription(row, at_period_end=False)
                ended += 1
            except Exception:
                logger.exception("payments: subscription %s of a deleted owner is NOT ended yet, it is still being paid", row.external_id)
    for page in OpenCheckout.objects.filter(provider=payer.name, environment=payer.environment).exclude(
        page_id="",
    ).select_related("account__owner").iterator():
        if accounts.is_gone(page.account, handler):
            try:
                _close_last_page(payer, page.page_id)
                page.delete()
            except Exception:
                logger.exception("payments: payment page %s of a deleted owner is NOT closed yet", page.page_id)
    return ended


def compare_with_payer() -> int:
    """Once a day: the payer's list against ours, both ways. Answers how many rows were wrong."""
    payer = _default()
    if payer is None:
        return 0
    ours = {
        row.external_id: row
        for row in Subscription.objects.filter(provider=payer.name, environment=payer.environment).exclude(status__in=FINAL)
    }
    met, wrong = set(), 0
    for state in _subscriptions(payer).subscriptions(get_installation()):
        met.add(state.external_id)
        row = ours.get(state.external_id)
        if row is None or _differs(row, state):
            wrong += _repair(payer, state.external_id, "unknown to us" if row is None else "different")
    for external_id in ours.keys() - met:  # ended there, or taken in by its customer without our mark
        before = ours[external_id].status
        wrong += _repair(payer, external_id, None, before=before)
    return wrong


def _differs(row: Subscription, state: SubscriptionState) -> bool:
    names: Iterable[str] = ("status", "product_id", "quantity", "access_until", "auto_renews")
    return any(getattr(row, name) != getattr(state, name) for name in names)


def _repair(payer: Payer, external_id: str, why: str | None, *, before: str = "") -> int:
    try:
        row = refresh(payer, external_id)
    except Exception:
        logger.exception("payments: could not compare subscription %s", external_id)
        return 1
    if why is None and (row is None or row.status == before):
        return 0
    logger.error("payments: subscription %s was %s; repaired. An event was lost", external_id, why or f"still {before} here")
    return 1


def _default() -> Payer | None:
    payer = get_payer()
    return payer if isinstance(payer, Subscriptions) else None


def _payer_of(subscription: Subscription) -> Payer:
    payer = get_payer(subscription.provider)
    if payer.environment != subscription.environment:
        raise PayerError(f"subscription {subscription.external_id} is {subscription.environment}, our key is {payer.environment}")
    return payer


def _subscriptions(payer: Payer) -> Subscriptions:
    if not isinstance(payer, Subscriptions):
        raise PayerError(f"{payer.name} sells no subscriptions")
    return payer
