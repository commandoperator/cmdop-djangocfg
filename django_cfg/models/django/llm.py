"""LLM governance: switch off one purpose of the shared LLM spend without a deploy of code.

Every django_llm call runs under a *purpose*, a dotted name such as ``ingestion.sites`` (the caller's ``purpose=``
keyword, else the innermost ``with llm_purpose(...)``, else ``"default"``). Name purposes to pause here::

    DjangoConfig(..., llm=LLMGovernanceConfig(paused_purposes=["ingestion", "translation"]))

A rule pauses its own name and every name below it on a dot: ``ingestion`` pauses ``ingestion.sites`` but not
``ingestionx``; ``"*"`` pauses everything. A paused call raises ``LLMPurposePaused`` before any network I/O.

Named ``LLMGovernanceConfig`` because ``django_cfg.modules.django_llm.LLMConfig`` (the module's env-backed client
settings) already exists under the short name.
"""

from __future__ import annotations

import re
from typing import List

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
    # Planned, not accepted yet (extra="forbid" refuses them until they ship):
    #   daily_budget_usd: dict[str, Decimal] — per purpose, prefix-aggregated, "*" = project total; a spent purpose
    #       raises LLMPurposeBudgetSpent (an LLMBudgetError) before I/O until 00:00 UTC.
    #   purpose_keys: dict[str, str] — purpose -> name of the env variable holding that purpose's own OpenRouter key
    #       (whose own daily limit is the hard cap).

    @field_validator("paused_purposes")
    @classmethod
    def _valid_rules(cls, value: List[str]) -> List[str]:
        return [validate_purpose_rule(item) for item in value]


__all__ = ["LLMGovernanceConfig", "PURPOSE_PATTERN", "validate_purpose_rule"]
