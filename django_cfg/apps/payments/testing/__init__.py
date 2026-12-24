"""A payer for tests: no SDK, no network, no keys. Your handler is tested as it runs, with real rows and transactions.

    from django_cfg.apps.payments.testing import FakePayer, use_fake_payer

    @pytest.fixture
    def payer(monkeypatch):
        return use_fake_payer(monkeypatch, handler="apps.billing.payments.Billing")

    def test_a_paid_plan_is_given(payer, user):
        subscription = payer.buy(user, "price_pro")
        assert plan_of(user) == "pro"
        payer.set(subscription.external_id, status="ended")
        assert plan_of(user) == "free"
"""

from __future__ import annotations

import itertools
import json
from collections.abc import Iterator
from dataclasses import replace
from datetime import timedelta
from typing import Any

from django.utils import timezone

from ..contract import (
    FINAL,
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
    SubscriptionState,
    SubscriptionStatus,
    Topic,
)

__all__ = ["FakePayer", "use_fake_payer"]


class FakePayer:
    """Keeps everything on the class, since a payer is made anew for every call. `use_fake_payer` empties it."""

    name = "fake"
    environment: str = Environment.LIVE

    subscriptions_there: dict[str, SubscriptionState] = {}
    pages_there: dict[str, Page] = {}
    requests: dict[str, PageRequest] = {}
    charges_there: dict[str, ChargeState] = {}
    calls: list[tuple[str, str]] = []
    down: bool = False
    _numbers = itertools.count(1)

    @classmethod
    def reset(cls) -> None:
        cls.environment = Environment.LIVE
        cls.subscriptions_there, cls.pages_there, cls.requests, cls.charges_there, cls.calls = {}, {}, {}, {}, []
        cls.down = False

    @classmethod
    def _next(cls, kind: str) -> str:
        return f"{kind}_{next(cls._numbers)}"

    def _call(self, name: str, subject: str = "") -> None:
        type(self).calls.append((name, subject))
        if type(self).down:
            raise PayerError("fake: no answer")

    # --- what a test does ---

    def buy(self, owner, product_id: str, *, quantity: int = 1, status: str = SubscriptionStatus.ACTIVE):
        """Go the whole way: open a page, pay it, receive the event. Answers our row."""
        from ..handler import SubscriptionOffer
        from ..subscriptions.services import start_checkout

        start_checkout(owner, SubscriptionOffer(product_id=product_id, quantity=quantity), payer=self)
        return self.set(self.pay(next(reversed(self.pages_there))), status=status)

    def pay(self, page_id: str) -> str:
        """The person pays; the event has not arrived yet. Answers the subscription's id."""
        request, external_id = self.requests[page_id], self._next("sub")
        self.subscriptions_there[external_id] = SubscriptionState(
            external_id=external_id, environment=self.environment, status=SubscriptionStatus.ACTIVE, raw_status="active",
            product_id=request.product_id, quantity=request.quantity, customer_id=request.customer_id or self._next("cus"),
            access_until=timezone.now() + timedelta(days=30), auto_renews=True, mark=request.mark,
        )
        self.pages_there[page_id] = replace(self.pages_there[page_id], status=PageStatus.PAID, subscription_id=external_id)
        return external_id

    def set(self, external_id: str, **changes: Any):
        """Change a subscription at the payer and send its event. Answers our row, or None when it is not ours."""
        from ..subscriptions.models import Subscription

        self.subscriptions_there[external_id] = replace(self.subscriptions_there[external_id], **changes)
        self.send(Topic.SUBSCRIPTION, external_id)
        return Subscription.objects.filter(provider=self.name, external_id=external_id).first()

    def set_charge(self, external_id: str, **changes: Any):
        """Change a charge at the payer and send its event. Answers our row, or None when it is not ours."""
        from ..charges.models import Payment

        self.charges_there[external_id] = replace(self.charges_there[external_id], **changes)
        self.send(Topic.CHARGE, external_id)
        return Payment.objects.filter(provider=self.name, external_id=external_id).first()

    def send(self, topic: str, subject_id: str, *, event_id: str | None = None, environment: str | None = None) -> str:
        from .. import events

        return events.receive(self, InboundEvent(
            event_id=event_id or self._next("evt"), event_type=f"fake.{topic}", topic=topic, subject_id=subject_id,
            environment=environment or self.environment,
        ))

    # --- the contract ---

    def read_event(self, body: bytes, headers) -> InboundEvent:
        """For tests of the webhook address: the signature is the word "fake", the body an `InboundEvent` as JSON."""
        if headers.get("Fake-Signature") != "fake":
            raise BadSignature("not signed by the fake payer")
        return InboundEvent(**json.loads(body))

    def subscription(self, external_id: str) -> SubscriptionState | None:
        self._call("subscription", external_id)
        return self.subscriptions_there.get(external_id)

    def subscriptions(self, installation: str) -> Iterator[SubscriptionState]:
        self._call("subscriptions")
        for state in list(self.subscriptions_there.values()):
            if state.mark and state.mark.installation == installation and state.status not in FINAL:
                yield state

    def open_page(self, request: PageRequest, *, idempotency_key: str) -> Page:
        self._call("open_page", request.product_id)
        page = Page(page_id=self._next("page"), status=PageStatus.OPEN, url="https://pay.example.com/page")
        self.pages_there[page.page_id], self.requests[page.page_id] = page, request
        return page

    def page(self, page_id: str) -> Page | None:
        self._call("page", page_id)
        return self.pages_there.get(page_id)

    def close_page(self, page_id: str) -> None:
        self._call("close_page", page_id)
        if self.pages_there[page_id].status != PageStatus.OPEN:
            raise PayerError("fake: the page is not open")
        self.pages_there[page_id] = replace(self.pages_there[page_id], status=PageStatus.CLOSED)

    def change_product(self, external_id: str, *, product_id: str, quantity: int) -> None:
        self._call("change_product", external_id)
        self.subscriptions_there[external_id] = replace(self.subscriptions_there[external_id], product_id=product_id, quantity=quantity)

    def end_subscription(self, external_id: str, *, at_period_end: bool) -> None:
        self._call("end_subscription", external_id)
        changes = {} if at_period_end else {"status": SubscriptionStatus.ENDED, "raw_status": "ended"}
        self.subscriptions_there[external_id] = replace(self.subscriptions_there[external_id], auto_renews=False, **changes)

    def portal_url(self, customer_id: str, *, return_url: str) -> str:
        self._call("portal_url", customer_id)
        return f"https://pay.example.com/portal/{customer_id}"

    def invoices(self, customer_id: str, *, limit: int) -> list[Invoice]:
        self._call("invoices", customer_id)
        return []

    def begin_charge(self, *, payment_id, amount, currency, mark: Mark, customer_id, idempotency_key) -> ChargeSession:
        self._call("begin_charge", payment_id)
        external_id = f"charge_{idempotency_key}"
        self.charges_there.setdefault(external_id, ChargeState(
            external_id=external_id, environment=self.environment, status=ChargeStatus.PENDING, amount=amount, currency=currency,
            payment_id=payment_id, mark=mark, client_secret=f"secret_{external_id}",
        ))
        return ChargeSession(external_id=external_id, client_secret=f"secret_{external_id}")

    def charge(self, external_id: str) -> ChargeState | None:
        self._call("charge", external_id)
        return self.charges_there.get(external_id)

    def cancel_charge(self, external_id: str) -> None:
        self._call("cancel_charge", external_id)
        if self.charges_there[external_id].status == ChargeStatus.SUCCEEDED:
            raise PayerError("fake: it is paid")
        self.charges_there[external_id] = replace(self.charges_there[external_id], status=ChargeStatus.CANCELLED)

    def refund(self, external_id: str, *, amount: int | None, idempotency_key: str) -> None:
        self._call("refund", external_id)
        state = self.charges_there[external_id]
        back = state.amount if amount is None else state.amount_refunded + amount
        self.charges_there[external_id] = replace(state, amount_refunded=back)


def use_fake_payer(monkeypatch, *, handler: str | None = None, **config: Any) -> FakePayer:
    """Make `FakePayer` the default payer for one test. Other `PaymentsConfig` fields may be given too."""
    from ..config import get_payments_config

    payments = get_payments_config()
    values = {
        "default_provider": "fake", "provider_registry": {**payments.provider_registry, "fake": f"{__name__}.FakePayer"},
        "success_url": "https://my.example.com/thanks", "cancel_url": "https://my.example.com/billing", **config,
    }
    if handler:
        values["handler"] = handler
    for name, value in values.items():
        monkeypatch.setattr(payments, name, value)
    FakePayer.reset()
    return FakePayer()
