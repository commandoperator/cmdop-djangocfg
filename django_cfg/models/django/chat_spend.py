"""Finite monetary bounds for one explicitly admitted chat workload.

The input reservation is the reviewed provider/model context ceiling, not a
token estimate derived from request bytes. Prices must cover every supported
billing tier (including reasoning/cache effects). Unsupported billing shapes
must not be enabled. The consumer owns that evidence and the allocation.
"""

from __future__ import annotations

import hashlib
import json
import re
from decimal import Decimal, ROUND_CEILING, localcontext
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

MAX_MICRO_USD = (1 << 63) - 1
_MODEL = re.compile(r"^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$")
_SCOPE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,127}$")


class ChatSpendRate(BaseModel):
    """Reviewed upper prices and hard context limit for one text-only model.

    OpenRouter routing is restricted by these maximum prices. Direct OpenAI
    requires a current reviewed standard-tier price. No live price lookup or
    zero-cost fallback is used for admission.
    """

    model_config = ConfigDict(extra="forbid", frozen=True, hide_input_in_errors=True)

    provider: Literal["openrouter", "openai"] = Field(description="Provider the reviewed prices apply to")
    model: str = Field(min_length=3, max_length=200, description="One concrete vendor/model slug, e.g. openai/gpt-4o-mini")
    pricing_revision: str = Field(min_length=1, max_length=200, description="Identifier of the reviewed price list these values come from")
    context_tokens: int = Field(
        strict=True, ge=1, le=100_000_000,
        description="Reviewed provider-enforced billable input/context ceiling, never a request-byte token estimate.",
    )
    billable_output_tokens: int = Field(
        strict=True, ge=1, le=100_000_000,
        description="Reviewed billable output ceiling including hidden/reasoning tokens; distinct from requested max_tokens.",
    )
    billing_evidence: str = Field(min_length=1, max_length=512, description="Where the reviewed prices and limits were taken from")
    provider_endpoint: str | None = Field(
        default=None, min_length=1, max_length=200,
        description="Reviewed OpenRouter endpoint selector for provider.only; required for OpenRouter, absent for direct OpenAI.",
    )
    input_usd_per_million: Decimal = Field(ge=0, max_digits=20, decimal_places=12, description="Upper USD price per million input tokens")
    output_usd_per_million: Decimal = Field(ge=0, max_digits=20, decimal_places=12, description="Upper USD price per million output tokens")
    request_usd: Decimal = Field(default=Decimal(0), ge=0, max_digits=20, decimal_places=12, description="Fixed USD fee per physical request")
    currency: Literal["USD"] = Field(default="USD", description="Currency of every price; USD only")

    @field_validator("input_usd_per_million", "output_usd_per_million", "request_usd", mode="before")
    @classmethod
    def decimal_prices(cls, value):
        if isinstance(value, bool | float) or not isinstance(value, str | int | Decimal):
            raise ValueError("Chat spend prices require exact decimal strings, integers or Decimal values.")
        try:
            parsed = Decimal(value)
        except (ValueError, ArithmeticError):
            raise ValueError("Chat spend prices must be finite nonnegative decimals.") from None
        if not parsed.is_finite() or parsed < 0:
            raise ValueError("Chat spend prices must be finite nonnegative decimals.")
        return parsed

    @field_validator("pricing_revision", "billing_evidence")
    @classmethod
    def revision_is_explicit(cls, value: str) -> str:
        if value != value.strip() or any(ord(c) < 32 for c in value):
            raise ValueError("Chat spend pricing requires a nonempty reviewed revision.")
        return value

    @model_validator(mode="after")
    def one_concrete_model(self):
        if not _MODEL.fullmatch(self.model) or self.model.startswith("openrouter/"):
            raise ValueError("Chat spend requires one concrete vendor/model slug without routing variants.")
        if self.provider == "openai":
            if not self.model.startswith("openai/") or self.provider_endpoint is not None:
                raise ValueError("Direct OpenAI spend requires an openai/model slug and no routing endpoint.")
        elif not self.provider_endpoint or not re.fullmatch(r"[A-Za-z0-9._/-]+", self.provider_endpoint):
            raise ValueError("OpenRouter spend requires a reviewed provider endpoint selector.")
        return self


class ChatSpendConfig(BaseModel):
    """An immutable admission snapshot; allocation identity is not new money.

    Every possible physical request reserves the reviewed billable input and
    output ceilings plus the fixed request fee. Request bytes are an independent hard
    transport limit. The finite allocation itself lives in the host ledger.
    """

    model_config = ConfigDict(extra="forbid", frozen=True, hide_input_in_errors=True)

    allocation_id: UUID = Field(description="Existing finite spend allocation in the host ledger")
    workload: str = Field(description="Identifier of the admitted chat workload")
    provider_scope: str = Field(description="Identifier of the approved provider connection the allocation is booked against")
    rate: ChatSpendRate = Field(description="Reviewed prices and limits for the model")
    max_requests: int = Field(strict=True, ge=1, le=64, description="Most physical provider requests in one turn")
    max_request_bytes: int = Field(strict=True, ge=1, le=16 * 1024 * 1024, description="Hard size limit of one request body in bytes")
    max_output_tokens: int = Field(strict=True, ge=1, le=100_000_000, description="Requested output token limit per request")
    tool_allowlist: tuple[str, ...] = Field(
        default=(),
        max_length=64,
        description="Reviewed non-inference host tools as module:qualname; built-in local KB tools need no entry.",
    )

    @field_validator("workload", "provider_scope")
    @classmethod
    def explicit_scope(cls, value: str) -> str:
        if not _SCOPE.fullmatch(value):
            raise ValueError("Chat spend scope must be a nonempty bounded identifier.")
        return value

    @field_validator("tool_allowlist")
    @classmethod
    def explicit_tools(cls, value: tuple[str, ...]) -> tuple[str, ...]:
        if len(set(value)) != len(value):
            raise ValueError("Chat spend tool identities must be unique.")
        for name in value:
            module, separator, qualname = name.partition(":")
            if not separator or not module or not qualname or len(name) > 256 or any(c.isspace() for c in name):
                raise ValueError("Chat spend tools require module:qualname identities.")
        return tuple(sorted(value))

    @model_validator(mode="after")
    def finite_ceiling(self):
        if self.max_output_tokens > min(self.rate.context_tokens, self.rate.billable_output_tokens):
            raise ValueError("Requested output cannot exceed the reviewed context and billable output ceilings.")
        ceiling = self.ceiling_micro_usd
        if ceiling <= 0 or ceiling > MAX_MICRO_USD:
            raise ValueError("Chat spend requires a positive signed-64-bit micro-USD ceiling.")
        return self

    @property
    def request_ceiling_micro_usd(self) -> int:
        """Round each physical request upward before multiplying the turn cap."""
        with localcontext() as context:
            context.prec = 64
            amount = (
                Decimal(self.rate.context_tokens) * self.rate.input_usd_per_million
                + Decimal(self.rate.billable_output_tokens) * self.rate.output_usd_per_million
                + self.rate.request_usd * Decimal(1_000_000)
            )
            if not amount.is_finite() or amount > MAX_MICRO_USD:
                raise ValueError("Chat spend request ceiling is outside signed-64-bit micro-USD.")
            return int(amount.to_integral_value(rounding=ROUND_CEILING))

    @property
    def ceiling_micro_usd(self) -> int:
        return self.request_ceiling_micro_usd * self.max_requests

    @property
    def fingerprint(self) -> str:
        """Public configuration only: never a credential, prompt or customer record."""
        raw = json.dumps(self.model_dump(mode="json"), sort_keys=True, separators=(",", ":"), ensure_ascii=True)
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()


class ChatVisitorSpendConfig(BaseModel):
    """Visitors' own finite allocation on a public mount with `spend`: the same reviewed rate and bounds as `spend`, booked
    to another provisioned allocation (and optionally another workload), so guests can never use the users' money."""

    model_config = ConfigDict(extra="forbid", frozen=True, hide_input_in_errors=True)

    allocation_id: UUID = Field(description="Existing finite allocation for visitors' turns; must differ from spend.allocation_id")
    workload: str | None = Field(default=None, description="Workload of that allocation; None = the same as spend.workload")

    @field_validator("workload")
    @classmethod
    def explicit_scope(cls, value: str | None) -> str | None:
        if value is not None and not _SCOPE.fullmatch(value):
            raise ValueError("Chat spend scope must be a nonempty bounded identifier.")
        return value

    def applied_to(self, spend: ChatSpendConfig) -> ChatSpendConfig:
        """`spend` with this allocation (and workload): the visitors' admission snapshot."""
        return ChatSpendConfig(**{**spend.model_dump(), "allocation_id": self.allocation_id, "workload": self.workload or spend.workload})


__all__ = ["ChatSpendConfig", "ChatSpendRate", "ChatVisitorSpendConfig", "MAX_MICRO_USD"]
