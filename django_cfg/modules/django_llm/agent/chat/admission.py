"""Durable monetary admission contracts for ready and custom chat hosts.

Amounts are integer USD microdollars. The ledger owns atomic storage; these
types deliberately know neither Django models nor provider credentials.
A retained reservation is an obligation, never a free or expired request.
"""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING, Any, Callable, Protocol

if TYPE_CHECKING:
    from django_cfg.models.django.chat_spend import ChatSpendConfig

MAX_MICRO_USD = (1 << 63) - 1
_SCOPE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.:/@-]{0,199}$")


class SpendDenied(RuntimeError):
    """A sanitized admission/accounting refusal; never include a provider body."""

    def __init__(self, code: str = "unavailable") -> None:
        self.code = code if re.fullmatch(r"[a-z][a-z0-9_]{0,63}", code) else "unavailable"
        super().__init__(f"Paid chat admission: {self.code}")


def micro_usd(value: int, *, positive: bool = False) -> int:
    """Validate a signed-bigint amount without coercing floats or booleans."""
    if type(value) is not int or not (1 if positive else 0) <= value <= MAX_MICRO_USD:
        raise SpendDenied("invalid_amount")
    return value


@dataclass(frozen=True)
class SpendIdentity:
    allocation_id: uuid.UUID
    workload: str
    provider_scope: str
    tenant_id: str
    owner_id: str
    thread_id: uuid.UUID
    user_message_id: uuid.UUID
    client_id: uuid.UUID | None
    answer_id: uuid.UUID

    def __post_init__(self) -> None:
        for name in ("allocation_id", "thread_id", "user_message_id", "answer_id"):
            if not isinstance(getattr(self, name), uuid.UUID):
                raise SpendDenied("invalid_identity")
        if self.client_id is not None and not isinstance(self.client_id, uuid.UUID):
            raise SpendDenied("invalid_identity")
        for name in ("workload", "provider_scope", "tenant_id", "owner_id"):
            value = getattr(self, name)
            if not isinstance(value, str) or not _SCOPE.fullmatch(value):
                raise SpendDenied("invalid_scope")


@dataclass(frozen=True)
class SpendRequest:
    identity: SpendIdentity
    bound_fingerprint: str
    reserve_micro_usd: int

    def __post_init__(self) -> None:
        if not isinstance(self.identity, SpendIdentity):
            raise SpendDenied("invalid_identity")
        if not isinstance(self.bound_fingerprint, str) or not re.fullmatch(r"[a-f0-9]{64}", self.bound_fingerprint):
            raise SpendDenied("invalid_bound")
        micro_usd(self.reserve_micro_usd, positive=True)


@dataclass(frozen=True)
class SpendTicket:
    request: SpendRequest

    def __post_init__(self) -> None:
        if not isinstance(self.request, SpendRequest):
            raise SpendDenied("invalid_reservation")


class SpendLedger(Protocol):
    """A storage-neutral, durable, atomic contract.

    Every operation verifies the complete immutable request identity and bound.
    reserve never provisions an allocation. claim_dispatch checks current
    eligibility and wins at most once. release_unstarted is a fenced
    RESERVED -> RELEASED transition: expiry/reaping alone is not that proof.
    settle accepts only a complete authoritative receipt, or a fenced local
    proof that zero provider calls occurred. Ambiguous paid outcomes stay held.
    Counter and reservation updates commit in the same transaction.
    """

    def reserve(self, request: SpendRequest, *, now: datetime) -> SpendTicket: ...
    def claim_dispatch(self, ticket: SpendTicket, *, now: datetime) -> bool: ...
    def release_unstarted(self, ticket: SpendTicket) -> bool: ...
    def settle(self, ticket: SpendTicket, *, charged_micro_usd: int, receipt_id: str) -> bool: ...
    def hold_unknown(self, ticket: SpendTicket) -> None: ...


@dataclass(frozen=True)
class MonetaryPolicy:
    """A reviewed finite allocation and its host's durable ledger.

    tenant_for is server-owned identity resolution, never a request-body field.
    Without it, each actor has a private tenant scope; organization-aware hosts
    must supply their existing authoritative scope resolver explicitly.
    """

    config: ChatSpendConfig
    ledger: SpendLedger = field(repr=False)
    tenant_for: Callable[[Any, Any], str] | None = field(default=None, repr=False)

    def __post_init__(self) -> None:
        from django_cfg.models.django.chat_spend import ChatSpendConfig

        if not isinstance(self.config, ChatSpendConfig):
            raise TypeError("config must be ChatSpendConfig")
        for method in ("reserve", "claim_dispatch", "release_unstarted", "settle", "hold_unknown"):
            if not callable(getattr(self.ledger, method, None)):
                raise TypeError("ledger must implement the complete SpendLedger contract")

    def spent(self, now: datetime) -> bool:
        """Read-only: the allocation cannot cover one more turn (what `reserve` would refuse as `allocation_spent`).
        A ledger without `is_spent` reads as not spent: the send-time refusal stays the authority."""
        check = getattr(self.ledger, "is_spent", None)
        return bool(check(self.config.allocation_id, self.config.ceiling_micro_usd, now=now)) if callable(check) else False

    def not_approved(self, task: str) -> str:
        """Why the approved rate does not cover what ``task`` means today, for the log and the admins; empty when it does.

        The budget was approved for one model at a highest price. A release or an override can give the task another model or a dearer one: then the
        chat waits for a person. A lower price is covered by the approval.
        """
        from django_cfg.modules.django_llm.catalog.tasks import task_policy

        rate = self.config.rate
        try:
            policy = task_policy(task)
        except ValueError as exc:
            now = f"the task cannot be read: {exc}"
        else:
            model = policy.models[0]  # a paid chat asks one model: the first, and never a fallback
            price = policy.prices[model]
            if model == rate.model and "input" in price and (
                Decimal(str(price["input"])) <= rate.input_usd_per_million and Decimal(str(price["output"])) <= rate.output_usd_per_million
            ):
                return ""
            now = f"{model} at {price.get('input')} / {price.get('output')}"
        return (
            f"The budget of this chat was approved for {rate.model} at no more than {rate.input_usd_per_million} / {rate.output_usd_per_million} USD per "
            f"million tokens in / out ({rate.pricing_revision}). Task {task!r} is now: {now}. The chat is paused until a person decides. To approve: "
            "review the model, then write it with its prices, limits and a new pricing_revision into ChatSpendConfig.rate. To stay with the approved "
            f'one: DJANGO_LLM_TASKS = {{"{task}": ["{rate.model}"]}}, with its price if the catalogue has none.'
        )

    def request(self, actor: Any, thread: Any, turn: Any) -> SpendRequest:
        visitor = getattr(thread, "visitor", "") if actor is None else ""
        if actor is None and not visitor:
            raise SpendDenied("invalid_identity")
        if visitor:
            # A visitor's turn: the thread's visitor key (an HMAC, never the token) is its owner and its private tenant.
            owner_id = tenant_id = f"visitor:{visitor}"
        else:
            model_label = getattr(getattr(actor, "_meta", None), "label_lower", "actor")
            owner_id = f"{model_label}:{actor.pk}"
            tenant_id = self.tenant_for(actor, thread) if self.tenant_for is not None else owner_id
        return SpendRequest(
            identity=SpendIdentity(
                allocation_id=self.config.allocation_id,
                workload=self.config.workload,
                provider_scope=self.config.provider_scope,
                tenant_id=tenant_id,
                owner_id=owner_id,
                thread_id=thread.pk,
                user_message_id=turn.user.id,
                client_id=turn.user.client_id,
                answer_id=turn.assistant.id,
            ),
            bound_fingerprint=self.config.fingerprint,
            reserve_micro_usd=self.config.ceiling_micro_usd,
        )


__all__ = [
    "MAX_MICRO_USD", "SpendDenied", "micro_usd", "SpendIdentity",
    "SpendRequest", "SpendTicket", "SpendLedger", "MonetaryPolicy",
]
