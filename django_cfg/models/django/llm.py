"""LLM governance: switch off one purpose of the shared LLM spend without a deploy of code.

Every django_llm call runs under a *purpose*, a dotted name such as ``ingestion.sites`` (the caller's ``purpose=``
keyword, else the innermost ``with llm_purpose(...)``, else ``"default"``). Name purposes to pause here::

    DjangoConfig(..., llm=LLMGovernanceConfig(paused_purposes=["ingestion", "translation"]))

A rule pauses its own name and every name below it on a dot: ``ingestion`` pauses ``ingestion.sites`` but not
``ingestionx``; ``"*"`` pauses everything. A paused call raises ``LLMPurposePaused`` before any network I/O.

A daily budget caps what a purpose may spend per UTC day::

    LLMGovernanceConfig(daily_budget_usd={"ingestion": 3, "*": 5})

The same prefix rule: a budget on ``ingestion`` counts ``ingestion`` and every ``ingestion.*``; ``"*"`` counts every
purpose. Spend is counted in the ``django_llm_purpose_spend`` table (provider ``usage.cost``, else the catalogue
estimate) whenever ``llm`` is set. Once a rule's spend reaches its budget, the next call raises
``LLMPurposeBudgetSpent`` before any network I/O until 00:00 UTC. Concurrent calls admitted just before the limit can
overshoot it by their own cost. A call whose cost is unknown counts ``unpriced_call_usd`` (default 0.01 USD), never
0. ``chat`` is not budgeted here: the ready chat has its own allocation
(``ChatConfig.daily_token_budget`` / ``spend``).

Named ``LLMGovernanceConfig`` because ``django_cfg.modules.django_llm.LLMConfig`` (the module's env-backed client
settings) already exists under the short name.
"""

from __future__ import annotations

import re
from decimal import Decimal
from typing import Dict, List

from pydantic import BaseModel, ConfigDict, Field, field_validator

#: Same grammar as ``django_llm.governance.PURPOSE_PATTERN`` (kept in step by a test; this module must not import the
#: LLM engine).
PURPOSE_PATTERN = r"[a-z0-9_]+(\.[a-z0-9_]+)*"
WILDCARD = "*"


def validate_purpose_rule(value: str) -> str:
    """A dotted lowercase purpose name, or ``"*"``; returned unchanged."""
    if not isinstance(value, str) or (value != WILDCARD and not re.fullmatch(PURPOSE_PATTERN, value)):
        raise ValueError(
            f"invalid LLM purpose {value!r}: use dotted lowercase names like 'ingestion.sites' ([a-z0-9_] between dots), or '*'"
        )
    return value


class LLMGovernanceConfig(BaseModel):
    """Who may spend on LLM calls right now. See the module docstring."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    paused_purposes: List[str] = Field(
        default_factory=list,
        description=(
            "Purposes whose LLM calls are refused before any network I/O (LLMPurposePaused). Prefix match on dots: "
            "'ingestion' pauses 'ingestion.sites'; '*' pauses every call; 'default' pauses calls that name no purpose"
        ),
    )
    daily_budget_usd: Dict[str, Decimal] = Field(
        default_factory=dict,
        description=(
            "USD per UTC day per purpose rule (prefix match on dots, '*' = every purpose). When a rule's counted spend "
            "reaches it, calls under that rule raise LLMPurposeBudgetSpent before any network I/O until 00:00 UTC. "
            "0 = no spend allowed. 'chat' is refused: the ready chat has its own allocation"
        ),
    )
    unpriced_call_usd: Decimal = Field(
        default=Decimal("0.01"),
        description=(
            "What one call with an unknown cost counts toward daily_budget_usd (the provider sent no usage.cost and "
            "the catalogue had no price). A budget must not treat it as free: set it near your dearest typical call. "
            "0 = count unpriced calls as free (the pre-2.4.197 behaviour)"
        ),
    )
    record_spend: bool = Field(
        default=True,
        description="Count every admitted call's cost in django_llm_purpose_spend (needed by daily_budget_usd and "
                    "manage.py llm_purposes)",
    )
    # Planned, not accepted yet (extra="forbid" refuses it until it ships):
    #   purpose_keys: dict[str, str] — purpose -> name of the env variable holding that purpose's own OpenRouter key.

    @field_validator("paused_purposes")
    @classmethod
    def _valid_rules(cls, value: List[str]) -> List[str]:
        return [validate_purpose_rule(item) for item in value]

    @field_validator("daily_budget_usd")
    @classmethod
    def _valid_budgets(cls, value: Dict[str, Decimal]) -> Dict[str, Decimal]:
        for rule, usd in value.items():
            validate_purpose_rule(rule)
            if rule == "chat" or rule.startswith("chat."):
                raise ValueError(
                    f"daily_budget_usd[{rule!r}]: the ready chat is not budgeted here, it has its own allocation "
                    "(ChatConfig.daily_token_budget, visitor_daily_token_budget for visitors' 'chat.anonymous', spend); "
                    "a rule here would count requests, not dollars"
                )
            if not usd.is_finite() or usd < 0:
                raise ValueError(f"daily_budget_usd[{rule!r}] must be a finite amount >= 0, got {usd}")
        return value

    @field_validator("unpriced_call_usd")
    @classmethod
    def _valid_unpriced(cls, value: Decimal) -> Decimal:
        if not value.is_finite() or value < 0:
            raise ValueError(f"unpriced_call_usd must be a finite amount >= 0, got {value}")
        return value


__all__ = ["LLMGovernanceConfig", "PURPOSE_PATTERN", "validate_purpose_rule"]
