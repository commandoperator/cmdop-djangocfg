"""Fusion presets — the source-of-truth model combos for the "AI council".

This sits in the catalog (next to ``roles`` / ``models`` verdicts) so the council
lineup lives in ONE place alongside the rest of the curated model knowledge —
not duplicated in the gateway. Consumers (the gateway's ``fusion`` service, a
future SDK, django) read ``DEFAULT_PRESETS`` from here and may OVERRIDE locally
when they need a runtime/per-fleet customization.

Each preset is a cost tier: a panel of proposers + a frontier synthesizer. Slugs
are concrete OpenRouter ids (verified live). The synthesizer is ALWAYS a strong
model — a cheap evaluator fails (style bias, picks the longest answer, can't
resolve contradictions). Source: cmdop fusion research (OpenRouter DRACO bench).

Why fusion is worth it (the concept, not a benchmark number): several CHEAP
panel models proposing in parallel + ONE frontier synth tends to BEAT a single
frontier model on quality AND come out CHEAPER overall — the panel's combined
cost stays below one solo frontier call. So fusion is a SAVING, not a premium;
treat it as the high-quality default for prose/reasoning, never as a costly
extra to ration.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

#: The synthesizer shared by every preset — one constant so the price lives in
#: one place: 1.00 / 5.00 USD per million tokens. No Claude in a default (the
#: owner, 2026-12-29: too dear). Before 2026-12-30 this was Opus 4.8, 5 / 25.
_SYNTH = "openrouter/openai/gpt-6.1-terra"

DEFAULT_PRESET = "budget"

#: Default provider routing for PANEL legs: prefer the fastest upstream provider
#: of each model (OpenRouter ``sort=throughput``). The council waits on its
#: SLOWEST node, so a slow provider of one panelist (e.g. a laggy Kimi endpoint)
#: stalls the whole turn — speed dominates price here. Kept as a plain dict so
#: the catalog stays free of a routing-package import; mirrors
#: ``django_cfg.modules.django_llm.routing.providers.THROUGHPUT.to_dict()``.
_PANEL_FAST: dict[str, Any] = {"sort": "throughput", "allow_fallbacks": True}


@dataclass(frozen=True)
class FusionCombo:
    """A cost-tiered council combo: panel of proposers + frontier synthesizer.

    ``label`` / ``hint`` are the picker presentation (one source of truth so the
    desktop ``/v1/tiers`` view and any SDK show the same names). ``order`` is the
    display rank — lower first; the default preset leads. ``panel_provider`` is
    the OpenRouter provider-routing policy applied to each PANEL leg (default:
    fastest provider — the council bottlenecks on its slowest node). The synth
    leg keeps the default balanced policy.
    """

    panel: tuple[str, ...]
    synth: str
    label: str = ""
    hint: str = ""
    order: int = 100
    panel_provider: dict[str, Any] = field(default_factory=lambda: dict(_PANEL_FAST))


#: The lineup. Edit THIS to retune the council. The published benchmark was of
#: panels with Claude; these combos are not measured.
DEFAULT_PRESETS: dict[str, FusionCombo] = {
    "budget": FusionCombo(
        panel=(
            "openrouter/google/gemini-3-flash-preview",
            "openrouter/moonshotai/kimi-k2.6",
            "openrouter/deepseek/deepseek-v4-pro",
        ),
        synth=_SYNTH,
        label="Council · Budget",
        hint="3-model panel → GPT-6.1 Terra synthesis. Best value.",
        order=10,
    ),
    # Cross-family fallback when baselines are comparable.
    "balanced": FusionCombo(
        panel=(
            "openrouter/google/gemini-3-flash-preview",
            "openrouter/qwen/qwen3.6-flash",
            "openrouter/meta-llama/llama-3.3-70b-instruct",
        ),
        synth=_SYNTH,
        label="Council · Balanced",
        hint="Cross-family panel (Gemini/Qwen/Llama) → GPT-6.1 Terra synthesis.",
        order=20,
    ),
    "premium": FusionCombo(
        panel=(
            _SYNTH,
            "openrouter/openai/gpt-5.5",
            "openrouter/google/gemini-3.1-pro-preview",
        ),
        synth=_SYNTH,
        label="Council · Premium",
        hint="Stronger panel (Terra/GPT-5.5/Gemini-Pro) → GPT-6.1 Terra synthesis.",
        order=30,
    ),
    "frontier": FusionCombo(
        panel=("openrouter/openai/gpt-5.5", "openrouter/google/gemini-3.1-pro-preview"),
        synth=_SYNTH,
        label="Council · Frontier",
        hint="Two strong models (GPT-5.5 + Gemini-Pro) → GPT-6.1 Terra synthesis.",
        order=40,
    ),
    # One model with itself: the synthesis phase, not only the difference of families, brings a gain.
    "self": FusionCombo(
        panel=(_SYNTH, _SYNTH),
        synth=_SYNTH,
        label="Council · Self",
        hint="GPT-6.1 Terra debating itself → its own synthesis. Single-vendor.",
        order=50,
    ),
}


def default_presets() -> dict[str, FusionCombo]:
    """A fresh copy of the source-of-truth presets (callers may mutate/override)."""
    return dict(DEFAULT_PRESETS)
