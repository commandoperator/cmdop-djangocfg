"""Billing accounts: from an owner to an account, and back from what a payer sent."""

from __future__ import annotations

import logging
import uuid

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction

from ..config import get_installation
from ..contract import Mark
from .models import BillingAccount, ProviderCustomer

logger = logging.getLogger(__name__)


def owner_is_user() -> bool:
    return BillingAccount._meta.get_field("owner").related_model is get_user_model()


def account_for(owner) -> BillingAccount:
    """The owner's account, made at the first purchase."""
    found = BillingAccount.objects.filter(owner=owner).first()
    if found:
        return found
    try:
        with transaction.atomic():
            return BillingAccount.objects.create(owner=owner, owner_ref=str(owner.pk)[:64])
    except IntegrityError:  # two first purchases at once
        return BillingAccount.objects.get(owner=owner)


def is_gone(account: BillingAccount, handler) -> bool:
    """The owner is deleted, for good or softly, and must pay nothing more."""
    return account.owner is None or handler.owner_is_gone(account.owner)


def lock(account_id: int) -> BillingAccount:
    """Take the account's lock until the transaction ends.

    `no_key`: other transactions may still add rows that point at the account.
    """
    return BillingAccount.objects.select_for_update(no_key=True, of=("self",)).get(pk=account_id)


def mark_for(account: BillingAccount) -> Mark:
    return Mark(installation=get_installation(), account_token=str(account.token))


def is_ours(mark: Mark | None) -> bool:
    return mark is not None and mark.installation == get_installation()


def is_foreign(mark: Mark | None) -> bool:
    """Marked by another installation that shares the payer's account with us."""
    return mark is not None and mark.installation != get_installation()


def by_mark(mark: Mark | None) -> BillingAccount | None:
    if not is_ours(mark):
        return None
    try:
        token = uuid.UUID(mark.account_token)
    except ValueError:
        return None
    return BillingAccount.objects.filter(token=token).first()


def by_customer(provider: str, environment: str, customer_id: str) -> BillingAccount | None:
    if not customer_id:
        return None
    row = ProviderCustomer.objects.select_related("account").filter(
        provider=provider, environment=environment, external_id=customer_id,
    ).first()
    return row.account if row else None


def customer_id(account: BillingAccount, provider: str, environment: str) -> str:
    """The payer's number for this account: the newest, "" before the first purchase."""
    return account.customers.filter(provider=provider, environment=environment).order_by("-pk").values_list(
        "external_id", flat=True,
    ).first() or ""


def remember_customer(account: BillingAccount, provider: str, environment: str, external_id: str) -> None:
    if not external_id:
        return
    row, _ = ProviderCustomer.objects.get_or_create(
        provider=provider, environment=environment, external_id=external_id, defaults={"account": account},
    )
    if row.account_id != account.pk:
        logger.error("payments: customer %s belongs to account %s, but was used by account %s", external_id, row.account_id, account.pk)
