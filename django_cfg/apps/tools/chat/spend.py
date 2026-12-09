"""PostgreSQL adapter for the shared chat monetary-admission protocol.

Only an explicitly provisioned allocation can admit a paid attempt. Every
transition locks that allocation first and then its reservation; no chat,
account or workflow-wide row is locked here. Expiry never releases money.
"""

from __future__ import annotations

from contextlib import contextmanager
from datetime import datetime
from typing import Iterator
from uuid import UUID

from django.db import DatabaseError, connections, transaction
from django.db.models import Q, Sum
from django.utils import timezone
from django.utils.connection import ConnectionDoesNotExist

from django_cfg.modules.django_llm.agent.chat.admission import (
    SpendDenied,
    SpendIdentity,
    SpendRequest,
    SpendTicket,
    micro_usd,
)

from .spend_models import ChatSpendAllocation, ChatSpendReservation


State = ChatSpendReservation.State
_HELD = {State.RESERVED, State.DISPATCHED, State.UNKNOWN}


def _key(value: str, *, limit: int = 200) -> str:
    if not isinstance(value, str) or len(value) > limit or not value:
        raise SpendDenied("invalid_identity")
    if value != value.strip() or any(ord(char) < 32 or ord(char) == 127 for char in value):
        raise SpendDenied("invalid_identity")
    return value


def _time(value: datetime) -> datetime:
    if not isinstance(value, datetime) or timezone.is_naive(value):
        raise SpendDenied("invalid_time")
    return value


def _request(request: SpendRequest) -> SpendRequest:
    if not isinstance(request, SpendRequest) or not isinstance(request.identity, SpendIdentity):
        raise SpendDenied("invalid_request")
    identity = request.identity
    for value in (
        identity.allocation_id, identity.thread_id, identity.user_message_id, identity.answer_id,
    ):
        if not isinstance(value, UUID):
            raise SpendDenied("invalid_identity")
    if identity.client_id is not None and not isinstance(identity.client_id, UUID):
        raise SpendDenied("invalid_identity")
    for value in (identity.workload, identity.provider_scope, identity.owner_id, request.bound_fingerprint):
        _key(value)
    _key(identity.tenant_id)
    micro_usd(request.reserve_micro_usd, positive=True)
    return request


def _ticket(ticket: SpendTicket) -> SpendRequest:
    if not isinstance(ticket, SpendTicket):
        raise SpendDenied("invalid_reservation")
    return _request(ticket.request)


def _identity_fields(request: SpendRequest) -> dict:
    identity = request.identity
    return {
        "answer_id": identity.answer_id,
        "allocation_id": identity.allocation_id,
        "workload": identity.workload,
        "provider_scope": identity.provider_scope,
        "tenant_id": identity.tenant_id,
        "owner_id": identity.owner_id,
        "thread_id": identity.thread_id,
        "user_message_id": identity.user_message_id,
        "client_id": identity.client_id,
        "bound_fingerprint": request.bound_fingerprint,
        "reserve_micro_usd": request.reserve_micro_usd,
    }


class DjangoSpendLedger:
    """Durable ready-app ledger; the adapter never creates or renews allocations.

    The caller supplies server-derived identities and a reviewed immutable full
    bound. It may settle only a complete authoritative charge for all covered
    provider attempts. A timeout, missing usage or stopped stream uses
    hold_unknown instead. release_unstarted is a mutually exclusive no-dispatch
    fence: it can win only before claim_dispatch.

    Use the same database alias as the ready chat's transaction. Non-PostgreSQL
    backends are refused rather than implying row-lock concurrency guarantees.
    """

    def __init__(self, *, using: str = "default") -> None:
        self.using = using

    @contextmanager
    def _locked(
        self, request: SpendRequest, *, allow_missing: bool = False,
    ) -> Iterator[tuple[ChatSpendAllocation, ChatSpendReservation | None]]:
        try:
            connection = connections[self.using]
            if connection.vendor != "postgresql" or not connection.features.has_select_for_update:
                raise SpendDenied("postgresql_required")
            with transaction.atomic(using=self.using):
                allocation = (
                    ChatSpendAllocation.objects.using(self.using).select_for_update()
                    .filter(pk=request.identity.allocation_id).first()
                )
                if allocation is None:
                    raise SpendDenied("allocation_unavailable")
                self._validate_allocation(allocation, request)
                self._validate_totals(allocation)
                # Filter by allocation before locking: a forged answer ID must not
                # lock a different allocation's reservation or reveal its contents.
                reservation = (
                    ChatSpendReservation.objects.using(self.using).select_for_update()
                    .filter(answer_id=request.identity.answer_id, allocation_id=allocation.pk).first()
                )
                if reservation is None:
                    if not allow_missing:
                        raise SpendDenied("reservation_unavailable")
                else:
                    self._validate_reservation(reservation, request)
                    if reservation.state in _HELD and allocation.reserved_micro_usd < request.reserve_micro_usd:
                        raise SpendDenied("allocation_unavailable")
                    if (
                        reservation.state == State.SETTLED
                        and allocation.spent_micro_usd < reservation.charged_micro_usd
                    ):
                        raise SpendDenied("allocation_unavailable")
                yield allocation, reservation
        except (DatabaseError, ConnectionDoesNotExist):
            # Driver exceptions can carry SQL parameters or connection details.
            raise SpendDenied("ledger_unavailable") from None

    def _validate_totals(self, allocation: ChatSpendAllocation) -> None:
        """Fail closed on missing or drifted accounting, not just negative totals.

        This scans only this finite allocation\'s indexed reservation history.
        Its row lock serializes supported writers without locking other scopes.
        A future optimization must retain independent consistency evidence.
        """
        actual = ChatSpendReservation.objects.using(self.using).filter(allocation_id=allocation.pk).aggregate(
            reserved=Sum("reserve_micro_usd", filter=Q(state__in=_HELD), default=0),
            spent=Sum("charged_micro_usd", filter=Q(state=State.SETTLED), default=0),
        )
        if (actual["reserved"], actual["spent"]) != (allocation.reserved_micro_usd, allocation.spent_micro_usd):
            raise SpendDenied("allocation_inconsistent")

    @staticmethod
    def _validate_allocation(allocation: ChatSpendAllocation, request: SpendRequest) -> None:
        identity = request.identity
        if allocation.workload != identity.workload or allocation.provider_scope != identity.provider_scope:
            raise SpendDenied("allocation_unavailable")
        if allocation.currency != "USD":
            raise SpendDenied("allocation_unavailable")
        ceiling = micro_usd(allocation.ceiling_micro_usd)
        reserved = micro_usd(allocation.reserved_micro_usd)
        spent = micro_usd(allocation.spent_micro_usd)
        if spent > ceiling or reserved > ceiling - spent:
            raise SpendDenied("allocation_unavailable")
        _time(allocation.valid_from)
        if allocation.expires_at is not None:
            _time(allocation.expires_at)
            if allocation.expires_at <= allocation.valid_from:
                raise SpendDenied("allocation_unavailable")

    @staticmethod
    def _validate_reservation(reservation: ChatSpendReservation, request: SpendRequest) -> None:
        if any(getattr(reservation, field) != value for field, value in _identity_fields(request).items()):
            raise SpendDenied("reservation_unavailable")
        if reservation.state in _HELD:
            valid = (
                reservation.charged_micro_usd is None
                and not reservation.receipt_id
                and reservation.resolved_at is None
            )
            if reservation.state == State.DISPATCHED:
                valid = valid and reservation.dispatched_at is not None
        elif reservation.state == State.SETTLED:
            valid = (
                reservation.charged_micro_usd is not None
                and bool(reservation.receipt_id)
                and reservation.resolved_at is not None
            )
            if valid:
                valid = micro_usd(reservation.charged_micro_usd) <= request.reserve_micro_usd
        elif reservation.state == State.RELEASED:
            valid = (
                reservation.charged_micro_usd == 0
                and not reservation.receipt_id
                and reservation.resolved_at is not None
            )
        else:
            valid = False
        if not valid:
            raise SpendDenied("reservation_unavailable")

    @staticmethod
    def _active(allocation: ChatSpendAllocation, now: datetime) -> None:
        if (
            not allocation.enabled or allocation.ceiling_micro_usd == 0
            or now < allocation.valid_from
            or (allocation.expires_at is not None and now >= allocation.expires_at)
        ):
            raise SpendDenied("allocation_unavailable")

    def _write_totals(self, allocation: ChatSpendAllocation, *, reserved: int, spent: int) -> None:
        micro_usd(reserved)
        micro_usd(spent)
        if spent > allocation.ceiling_micro_usd or reserved > allocation.ceiling_micro_usd - spent:
            raise SpendDenied("allocation_unavailable")
        changed = ChatSpendAllocation.objects.using(self.using).filter(pk=allocation.pk).update(
            reserved_micro_usd=reserved, spent_micro_usd=spent, updated_at=timezone.now(),
        )
        if changed != 1:
            raise SpendDenied("allocation_unavailable")

    def _transition(self, reservation: ChatSpendReservation, **fields) -> None:
        changed = (
            ChatSpendReservation.objects.using(self.using)
            .filter(answer_id=reservation.answer_id, allocation_id=reservation.allocation_id, state=reservation.state)
            .update(**fields)
        )
        if changed != 1:
            raise SpendDenied("reservation_unavailable")

    def is_spent(self, allocation_id, reserve_micro_usd: int, *, now: datetime) -> bool:
        """Read-only: would `reserve` of `reserve_micro_usd` answer `allocation_spent` now? No lock, no write; a missing,
        disabled or expired allocation is not "spent" (reserve answers `allocation_unavailable` for it)."""
        allocation = ChatSpendAllocation.objects.using(self.using).filter(pk=allocation_id).first()
        if allocation is None:
            return False
        try:
            self._active(allocation, _time(now))
        except SpendDenied:
            return False
        remaining = allocation.ceiling_micro_usd - allocation.spent_micro_usd - allocation.reserved_micro_usd
        return reserve_micro_usd > remaining

    def reserve(self, request: SpendRequest, *, now: datetime) -> SpendTicket:
        request = _request(request)
        now = _time(now)
        with self._locked(request, allow_missing=True) as (allocation, reservation):
            if reservation is not None:
                # Returning the original immutable ticket does not reopen a closed
                # attempt, bypass expiry or increment a counter twice.
                return SpendTicket(request=request)
            self._active(allocation, now)
            remaining = allocation.ceiling_micro_usd - allocation.spent_micro_usd - allocation.reserved_micro_usd
            if request.reserve_micro_usd > remaining:
                raise SpendDenied("allocation_spent")  # what is left cannot cover one full turn
            ChatSpendReservation.objects.using(self.using).create(
                **_identity_fields(request), created_at=now,
            )
            self._write_totals(
                allocation,
                reserved=allocation.reserved_micro_usd + request.reserve_micro_usd,
                spent=allocation.spent_micro_usd,
            )
        return SpendTicket(request=request)

    def claim_dispatch(self, ticket: SpendTicket, *, now: datetime) -> bool:
        request = _ticket(ticket)
        now = _time(now)
        with self._locked(request) as (allocation, reservation):
            if reservation.state != State.RESERVED:
                return False
            self._active(allocation, now)
            self._transition(reservation, state=State.DISPATCHED, dispatched_at=now)
            return True

    def release_unstarted(self, ticket: SpendTicket) -> bool:
        request = _ticket(ticket)
        with self._locked(request) as (allocation, reservation):
            if reservation.state != State.RESERVED:
                return False
            if allocation.reserved_micro_usd < request.reserve_micro_usd:
                raise SpendDenied("allocation_unavailable")
            self._transition(
                reservation, state=State.RELEASED, charged_micro_usd=0, resolved_at=timezone.now(),
            )
            self._write_totals(
                allocation,
                reserved=allocation.reserved_micro_usd - request.reserve_micro_usd,
                spent=allocation.spent_micro_usd,
            )
            return True

    def settle(self, ticket: SpendTicket, *, charged_micro_usd: int, receipt_id: str) -> bool:
        request = _ticket(ticket)
        charged = micro_usd(charged_micro_usd)
        receipt_id = _key(receipt_id, limit=128)
        if charged > request.reserve_micro_usd:
            raise SpendDenied("settlement_over_bound")
        with self._locked(request) as (allocation, reservation):
            if reservation.state == State.SETTLED:
                if reservation.charged_micro_usd == charged and reservation.receipt_id == receipt_id:
                    return False
                raise SpendDenied("settlement_conflict")
            if reservation.state not in {State.DISPATCHED, State.UNKNOWN}:
                raise SpendDenied("settlement_unavailable")
            if allocation.reserved_micro_usd < request.reserve_micro_usd:
                raise SpendDenied("allocation_unavailable")
            self._transition(
                reservation, state=State.SETTLED, charged_micro_usd=charged,
                receipt_id=receipt_id, resolved_at=timezone.now(),
            )
            self._write_totals(
                allocation,
                reserved=allocation.reserved_micro_usd - request.reserve_micro_usd,
                spent=allocation.spent_micro_usd + charged,
            )
            return True

    def hold_unknown(self, ticket: SpendTicket) -> None:
        request = _ticket(ticket)
        with self._locked(request) as (_allocation, reservation):
            if reservation.state in {State.RESERVED, State.DISPATCHED}:
                # An ambiguous pre-dispatch crash also loses its dispatch right.
                # Neither age nor another worker may turn that uncertainty into credit.
                self._transition(reservation, state=State.UNKNOWN)
