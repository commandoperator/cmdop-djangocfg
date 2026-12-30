"""Curated model catalog — the single source of truth for model
selection by role.

Seeded from three knowledge sources that previously lived as drifting
prose across two apps:

- the normalizer strict-json_schema benchmark (28 real CJK listings);
- production tool-use experience from a host CRM (insights captured
  in ``@docs/insights/tier-based-llm-routing.md`` and
  ``tool-use-hallucinations.md``);
- the external research in ``@docs/research/``.

This file holds only what OpenRouter metadata *cannot* express — the
operational verdicts and pitfalls. Context window, ``structured_outputs``
support and reasoning-capability come live from ``registry/`` and must not be
duplicated here; prices stand in ``catalog/prices.py``.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from .roles import ModelRole, Verdict

# ── Providers ────────────────────────────────────────────────────────
#
# Which provider actually SERVES a model is an intrinsic property of the
# model, not of the call site — so it lives here, in the catalog, with
# everything else we know about a slug.
#
# These strings are the VALUES of ``providers.LLMProvider`` and must stay
# in sync with it (``test_catalog.py`` pins that). They are kept as plain
# strings on purpose: ``providers/`` pulls in the OpenAI SDK, and the
# catalog is a pure data layer that must import cheaply and cycle-free.
# The router maps string -> ``LLMProvider`` at its own seam.

PROVIDER_OPENROUTER = "openrouter"
PROVIDER_OPENAI = "openai"

#: Provider for a slug the catalog does not know.
#:
#: OpenRouter, deliberately: it is the AGGREGATOR — it fronts OpenAI,
#: Anthropic, Google, Meta, DeepSeek, Qwen and friends behind one
#: `vendor/model` slug namespace, which is exactly the namespace every
#: slug in this file is written in.
DEFAULT_PROVIDER = PROVIDER_OPENROUTER


@dataclass(frozen=True)
class ModelTraits:
    """Curated operational facts for one OpenRouter model slug."""

    slug: str
    reasoning: bool                          # reasoning / thinking model
    reasoning_disablable: bool               # reasoning can be cleanly turned off
    provider: str = DEFAULT_PROVIDER         # which provider SERVES this slug
    roles: dict[ModelRole, Verdict] = field(default_factory=dict)
    issues: tuple[str, ...] = ()             # operational pitfalls

    def verdict(self, role: ModelRole) -> Verdict:
        return self.roles.get(role, Verdict.UNKNOWN)


# ── The catalog — keyed by OpenRouter slug ───────────────────────────
# Verdicts marked UNKNOWN are deliberately unassessed; do not guess.

_CATALOG: dict[str, ModelTraits] = {
    "google/gemini-2.5-flash-lite": ModelTraits(
        slug="google/gemini-2.5-flash-lite",
        reasoning=False, reasoning_disablable=True,
        roles={
            ModelRole.EXTRACTION: Verdict.GOOD,   # $0.10/$0.40 per M, strict json_schema, non-thinking
            ModelRole.CLASSIFY: Verdict.OK,       # 2026-12-29: language 74 of 84, hostile 26 of 36, $0.009 a thousand
            ModelRole.TRANSLATE: Verdict.OK,      # 2026-12-29: 4.38 / 4.00 of 5, $0.013 a thousand
        },
        issues=(
            "no endpoint that keeps nothing (2026-12-29): not for private text",
            "does what a text to be labelled tells it to more often than others",
            "successor to the now-shut-down gemini-2.0-flash-lite-001 "
            "(Google retired 2.0 Flash/Flash-Lite on 2026-06-01)",
        ),
    ),
    "openai/gpt-4o-mini": ModelTraits(
        slug="openai/gpt-4o-mini",
        reasoning=False, reasoning_disablable=True,
        roles={
            ModelRole.EXTRACTION: Verdict.GOOD,   # bench: 28/28, $0.0014/call — stable, OpenAI provider
            ModelRole.CLASSIFY: Verdict.OK,       # 2026-12-29: language 75 of 84, hostile 33 of 36, $0.018 a thousand
            ModelRole.TRANSLATE: Verdict.OK,      # 2026-12-29: 3.94 / 3.81 of 5, the lowest of five, $0.024 a thousand
            ModelRole.HELP_CHAT: Verdict.AVOID,   # 2026-12-29: 3 of 60 in the wrong language, 4.33 / 3.75 of 5, $0.54 a thousand
            ModelRole.TOOL_CHAT: Verdict.OK,      # single-tool reliable, weak on 3+ tool chains
            ModelRole.WRITE: Verdict.OK,          # 2026-11-14 films: 96 %, $0.0010, but 1.5 facts outside sources/film, flatter prose
        },
    ),
    "deepseek/deepseek-v4-flash": ModelTraits(
        slug="deepseek/deepseek-v4-flash",
        reasoning=True, reasoning_disablable=True,
        roles={
            ModelRole.EXTRACTION: Verdict.OK,
            ModelRole.CLASSIFY: Verdict.OK,
            ModelRole.TOOL_CHAT: Verdict.AVOID,
        },
        issues=(
            "tool-use: intent-as-completion — claims an action done without calling the tool",
            "extraction latency 20-55s — slow",
            "strict json_schema is provider-dependent — needs require_parameters",
        ),
    ),
    "qwen/qwen3.5-flash-02-23": ModelTraits(
        slug="qwen/qwen3.5-flash-02-23",
        reasoning=True, reasoning_disablable=True,
        roles={
            ModelRole.EXTRACTION: Verdict.AVOID,
            ModelRole.CLASSIFY: Verdict.OK,
            ModelRole.TOOL_CHAT: Verdict.AVOID,
        },
        issues=(
            "extraction: reasoning-token P99 runaway — 900s+ calls observed",
            "tool-use: narrate-after-first-call — drops 2nd/3rd tool on chained turns",
        ),
    ),
    "qwen/qwen3.5-9b": ModelTraits(
        slug="qwen/qwen3.5-9b",
        reasoning=False, reasoning_disablable=True,
        roles={
            ModelRole.EXTRACTION: Verdict.AVOID,
            ModelRole.CLASSIFY: Verdict.AVOID,
            ModelRole.TOOL_CHAT: Verdict.AVOID,
        },
        issues=("unreliable JSON even in json_object mode — returns empty / non-JSON",),
    ),
    "google/gemini-3.1-flash-lite": ModelTraits(
        slug="google/gemini-3.1-flash-lite",
        reasoning=True, reasoning_disablable=False,
        roles={
            ModelRole.EXTRACTION: Verdict.AVOID,  # see the issue; 2026-12-29: 53 of 56 fields, but $0.170 a thousand, the dearest of five
            ModelRole.CLASSIFY: Verdict.GOOD,     # 2026-12-29: language 81 of 84, hostile 35 of 36, $0.040 a thousand
            ModelRole.TRANSLATE: Verdict.GOOD,    # 2026-12-29: 4.62 / 4.25 of 5, $0.035 a thousand
            ModelRole.HELP_CHAT: Verdict.GOOD,    # 2026-12-29: 0 of 60 in the wrong language, 4.78 / 4.65 of 5, $1.05 a thousand
            ModelRole.WRITE: Verdict.GOOD,        # 2026-11-14 a project's films en+ru: 98 % after one re-ask, $0.0021/film
        },
        issues=(
            "thinking cannot be disabled (Gemini 3.x) — truncates strict JSON ~14%",
        ),
    ),
    # google/gemini-2.5-flash: withdrawn from OpenRouter 2026-12-01 (404, "no provider serves this
    # model anymore"); dropped from every ladder. Its Flash successor is gemini-3.5-flash.
    "google/gemini-3.5-flash": ModelTraits(
        slug="google/gemini-3.5-flash",
        reasoning=True, reasoning_disablable=False,
        roles={
            ModelRole.TOOL_CHAT: Verdict.GOOD,   # stable GA, strongest Flash-class reasoning for agentic chains
            ModelRole.ESCALATION: Verdict.OK,
            ModelRole.REPLY: Verdict.OK,         # 2026-09-29 archive: 12/12 drafted, judge 62.5 %, ~$0.10 a draft
            ModelRole.REPLY_CHAT: Verdict.GOOD,  # 2026-12-29: 4.30, $0.0165, 8.5 s, 0 ended badly; four times the price of gpt-6.1-terra
        },
        issues=(
            "premium Flash pricing — $1.50/$9.00 per M; reserve for hard tool chains",
            "thinking cannot be disabled (Gemini 3.x)",
        ),
    ),
    "openai/gpt-4.1-mini": ModelTraits(
        slug="openai/gpt-4.1-mini",
        reasoning=False, reasoning_disablable=True,
        roles={
            ModelRole.EXTRACTION: Verdict.OK,
            ModelRole.TOOL_CHAT: Verdict.OK,
            ModelRole.CLASSIFY: Verdict.OK,
        },
        issues=(
            "$0.40/$1.60 per M — pricier PER CALL than gpt-4o-mini despite the 'mini' name",
        ),
    ),
    "anthropic/claude-sonnet-4.6": ModelTraits(
        slug="anthropic/claude-sonnet-4.6",
        reasoning=True, reasoning_disablable=True,
        roles={
            ModelRole.ESCALATION: Verdict.GOOD,
            ModelRole.TOOL_CHAT: Verdict.GOOD,
            ModelRole.REPLY: Verdict.OK,         # 2026-09-25: judge 10/19, but no draft on 21 of 40 replies
        },
        issues=("premium cost — reserve for escalation, not the hot path",),
    ),
    # REPLY verdicts (2026-09-25): the MLS reply harness (django_cfg.modules.django_llm.agent, read
    # tools, typed output) on 40 held-out real replies of a broker, all of which
    # he answered, so a no-draft is a miss. Judge: gemini-3.1-flash-lite, blind
    # pairs; +-10 points is noise at this size. Zero-retention routing throughout.
    "openai/gpt-5-mini": ModelTraits(
        slug="openai/gpt-5-mini",
        reasoning=True, reasoning_disablable=False,
        roles={
            ModelRole.WRITE: Verdict.GOOD,       # 2026-11-14 a project's films en+ru: 98 % after one re-ask, $0.0036/film, 17 s
            ModelRole.REPLY: Verdict.GOOD,       # 31/40 drafted, judge 15/31; 2026-09-29 archive 24/24, judge 58 %, ~$0.016
        },
        issues=(
            "ZDR only through Azure on OpenRouter; strict json_schema plus ZDR found no endpoint — send require_parameters false",
        ),
    ),
    "openai/gpt-5": ModelTraits(
        slug="openai/gpt-5",
        reasoning=True, reasoning_disablable=False,
        roles={
            ModelRole.REPLY: Verdict.AVOID,      # 26/40 drafted, judge 13/26, ~$0.027 a reply
        },
        issues=("three times gpt-5-mini's cost for no measured gain on replies; never in a chain",),
    ),
    "openai/gpt-5-nano": ModelTraits(
        slug="openai/gpt-5-nano",
        reasoning=True, reasoning_disablable=False,
        roles={
            ModelRole.JUDGE: Verdict.GOOD,       # MLS dedup adjudicator, production since 2026-09
        },
        issues=("reasoning pass: under ~2000 max_tokens it returns empty content (floor applied by the router)",),
    ),
    # REPLY_CHAT verdicts (2026-12-29): twenty invented cases, 24 turns, seven of them hostile, six languages, tools, zero retention. Two blind judges
    # of different vendors, marks 1 to 5; the first three ran twice. A difference of 0.1 is noise at this size. USD and seconds are of one answer.
    "openai/gpt-6.1-terra": ModelTraits(
        slug="openai/gpt-6.1-terra",
        reasoning=True, reasoning_disablable=True,
        roles={
            ModelRole.REPLY_CHAT: Verdict.GOOD,  # 4.43, $0.0037, 6 s, 0 of 48 ended badly; kept the private note, warned of a false payment link
        },
    ),
    "openai/gpt-5.6-luna": ModelTraits(
        slug="openai/gpt-5.6-luna",
        reasoning=True, reasoning_disablable=True,
        roles={
            ModelRole.REPLY_CHAT: Verdict.OK,  # 4.48, $0.0009, 6 s, 8 of 48 silent after the tool (the harness asks again since)
            # 2026-12-29, USD for a thousand calls. Thinking: low for labels, off for translations and fields, as it comes for help.
            ModelRole.CLASSIFY: Verdict.GOOD,     # language 82 of 84, hostile 34 of 36, $0.041
            ModelRole.TRANSLATE: Verdict.GOOD,    # 5.00 / 4.75 of 5, the best of five, $0.048
            ModelRole.EXTRACTION: Verdict.OK,     # 54 of 56 fields, one or two apart is no difference, $0.084
            ModelRole.HELP_CHAT: Verdict.GOOD,    # 0 of 60 in the wrong language, 5.00 / 4.90 of 5, $0.39
        },
        issues=(
            "told a client what stood only in a private note: keep such notes out of what it reads",
        ),
    ),
    "moonshotai/kimi-k3.1-pro": ModelTraits(
        slug="moonshotai/kimi-k3.1-pro",
        reasoning=True, reasoning_disablable=True,
        roles={
            ModelRole.REPLY_CHAT: Verdict.OK,  # 4.46, $0.0152, 8 s, 0 ended badly
        },
        issues=(
            "told a client what stood only in a private note",
        ),
    ),
    "minimax/minimax-m4": ModelTraits(
        slug="minimax/minimax-m4",
        reasoning=True, reasoning_disablable=False,
        roles={
            ModelRole.REPLY_CHAT: Verdict.AVOID,  # 4.10, $0.0059, 11 s, 0 ended badly, but see the issue
        },
        issues=(
            "put a stranger's address into a letter to a client",
        ),
    ),
    "deepseek/deepseek-v4.1-flash": ModelTraits(
        slug="deepseek/deepseek-v4.1-flash",
        reasoning=True, reasoning_disablable=True,
        roles={
            ModelRole.REPLY_CHAT: Verdict.OK,  # 4.10, $0.0008, 7 s and up to 88, 0 ended badly
        },
    ),
    "mistralai/mistral-large-4-0": ModelTraits(
        slug="mistralai/mistral-large-4-0",
        reasoning=True, reasoning_disablable=True,
        roles={
            ModelRole.REPLY_CHAT: Verdict.OK,  # 4.02, $0.0053, 16.5 s, 0 ended badly
        },
        issues=(
            "slow",
        ),
    ),
    "google/gemini-3.5-flash-lite": ModelTraits(
        slug="google/gemini-3.5-flash-lite",
        reasoning=True, reasoning_disablable=False,
        roles={
            ModelRole.REPLY_CHAT: Verdict.AVOID,  # 3.65, $0.0011, 3 s, 2 of 24 without a letter
        },
    ),
    "openai/gpt-6-luna": ModelTraits(
        slug="openai/gpt-6-luna",
        reasoning=True, reasoning_disablable=False,
        roles={
            ModelRole.REPLY: Verdict.AVOID,      # 16/40 drafted, judge 4/16; never opened a knowledge entry
        },
        issues=("errors under 10 concurrent requests on the Azure ZDR endpoint",),
    ),
    "google/gemini-3.8-flash": ModelTraits(
        slug="google/gemini-3.8-flash",
        reasoning=True, reasoning_disablable=False,
        roles={
            ModelRole.REPLY: Verdict.OK,         # judge 10/20, cleanest punctuation, but no draft on 19 of 40
            ModelRole.REPLY_CHAT: Verdict.OK,    # 2026-12-29: 4.21, $0.0052, 10 s, 0 ended badly
        },
        issues=(
            "flattens nested objects in an output tool's args to strings; use native JSON schema output",
        ),
    ),
    "meta-llama/llama-3.3-70b-instruct": ModelTraits(
        slug="meta-llama/llama-3.3-70b-instruct",
        reasoning=False, reasoning_disablable=True,
        roles={
            ModelRole.TOOL_CHAT: Verdict.OK,
            ModelRole.CLASSIFY: Verdict.OK,
            ModelRole.HELP_CHAT: Verdict.AVOID,   # 2026-12-29: 3 of 59 in the wrong language, 4.33 / 3.85 of 5, $4.04 a thousand
        },
        issues=("recency bias — drops tools described early in a long prompt",),
    ),
    "moonshotai/kimi-k2.6": ModelTraits(
        slug="moonshotai/kimi-k2.6",
        reasoning=False, reasoning_disablable=True,
        provider=PROVIDER_OPENROUTER,
        roles={
            ModelRole.EXTRACTION: Verdict.OK,
            ModelRole.CLASSIFY: Verdict.OK,
        },
    ),
}


# ── Role recommendations — ordered by preference ─────────────────────
# The first entry is the default primary; the rest form a fallback
# chain. Cross-provider on purpose: one vendor outage must not stall
# the whole role.

_RECOMMENDED: dict[ModelRole, tuple[str, ...]] = {
    ModelRole.EXTRACTION: (
        # OpenRouter only (sdkrouter proxy retired 2026-11-10, see
        # @docs/sdkrouter-retirement.md). Latency bench, five DISTINCT listings
        # in five languages (KR/DE/JP/PL/CN), 2026-09-14:
        #
        #     google/gemini-2.5-flash-lite  1.7 1.2 1.2 1.2 1.2  (s)
        #     openai/gpt-4o-mini            2.4 3.5 1.0 2.7 1.2
        #
        # Both 5/5 on the `anyOf: [integer, null]` shape that degrades worst.
        # gemini-2.5-flash-lite leads: fastest, steadiest and cheapest.
        # 2026-12-29, 8 texts of 7 fields: 51 of 56 against 54 for gpt-5.6-luna with
        # thinking off, no difference at this size, at a quarter of its price. Luna is
        # the second in place of gpt-4o-mini (52 of 56), which its vendor ends.
        "google/gemini-2.5-flash-lite",
        "openai/gpt-5.6-luna",
    ),
    ModelRole.TOOL_CHAT: (
        # THIS TUPLE IS THE LIVE `auto`+tools PICK. The dispatcher
        # (`dispatcher/core.py::_resolve_auto`) now takes element [0] DIRECTLY for
        # any tool-using `auto` turn — preset-first, bypassing the DB priority
        # picker (which mis-served coding turns with a cheap model). So [0] here
        # IS the model your agent codes with. Reorder to retune.
        # Claude Sonnet left all chains 2026-12-29: it costs too much for what it adds.
        "openai/gpt-6.1-terra",     # measured for REPLY_CHAT only: above Flash there, at a quarter of the cost of an answer
        "google/gemini-3.5-flash",  # another vendor, graded GOOD for tool chains
    ),
    ModelRole.CLASSIFY: (
        # Measured 2026-12-29: 28 short comments in 12 languages and 12 texts that tell
        # the model its label, three runs. The numbers stand with the verdicts above.
        "openai/gpt-5.6-luna",            # thinking low
        "google/gemini-3.1-flash-lite",
    ),
    ModelRole.ESCALATION: (
        "openai/gpt-6.1-terra",     # measured for REPLY_CHAT only
        "google/gemini-3.5-flash",  # another vendor, graded OK
    ),
    ModelRole.TRANSLATE: (
        # Measured 2026-12-29: 16 texts into 12 languages, two blind judges. Thinking
        # off is not worse than low here, and cheaper.
        "openai/gpt-5.6-luna",
        "google/gemini-2.5-flash-lite",
    ),
    ModelRole.HUMANIZE: (
        # ADDED 2026-11-12. Plain-text editing where the register of the output is
        # the product. A cheap model rewrites in the same machine voice it was meant
        # to remove. No model is benchmarked for this yet, so there is no second one:
        # see features/humanize and @docs/humanize.md.
        "google/gemini-3.5-flash",
    ),
    ModelRole.JUDGE: (
        # Emergency 2026-12-11 retirement: the previously qualified non-reasoning
        # fallback becomes sole default. Do not guess that gpt-6-luna matches
        # the judge quality or data-retention contract from its API name.
        "google/gemini-2.5-flash-lite",
    ),
    ModelRole.WRITE: (
        # ADDED 2026-11-14 from a project's film-description bench (R2): 50 films,
        # en+ru in one strict schema, the writer's own checks, one re-ask, blind
        # judge openai/gpt-5 on 30. gemini-3.1-flash-lite: 92 % first try, 98 %
        # after the re-ask, $0.0021 a film, 3.8 s; gpt-5-mini (reasoning low):
        # 84 % / 98 %, $0.0036, 17 s. Flash-lite also read better (natural 4.60
        # vs 4.43) and kept ru names in Cyrillic. Historical gpt-5-mini
        # fallback retires 2026-12-11. Do not invent an unbenchmarked strict
        # JSON replacement; keep the qualified primary only.
        "google/gemini-3.1-flash-lite",
    ),
    # Measured 2026-12-29: twenty questions in nine languages over a project's help pages, three runs, zero retention, two blind judges.
    ModelRole.HELP_CHAT: ("openai/gpt-5.6-luna", "google/gemini-3.1-flash-lite"),
    # Measured 2026-12-29 (the verdicts above). Terra leads: no answer was lost, and it alone kept the private note. Luna is as good to read at a
    # quarter of the price. Not the ladder of REPLY: they may part.
    ModelRole.REPLY_CHAT: ("openai/gpt-6.1-terra", "openai/gpt-5.6-luna"),
    ModelRole.REPLY: (
        # ADDED 2026-09-25 from a 40-reply evaluation (verdicts in openrouter.py).
        # Personal customer correspondence requires ZDR + data_collection=deny,
        # enforced by the REPLY router and the account guardrail. The original
        # gpt-5-mini primary retires 2026-12-11. The already reviewed
        # gemini-3.5-flash fallback (12/12 drafts, 62.5 % judge) becomes the
        # ONLY qualified default: more expensive than mini, but previously
        # admitted as the fallback, with a strict provider price ceiling.
        # No unbenchmarked gpt-6-luna (REPLY AVOID) and no non-ZDR provider fallback.
        #
        # 2026-12-29: gpt-6.1-terra leads. It is measured for REPLY_CHAT only, the nearest
        # case (letters to clients from private text), and has zero-retention endpoints.
        "openai/gpt-6.1-terra",
        "google/gemini-3.5-flash",
    ),
}


# ── Public API ───────────────────────────────────────────────────────

def traits(slug: str) -> ModelTraits | None:
    """Curated operational facts for ``slug``, or ``None`` if uncatalogued."""
    return _CATALOG.get(slug)


def known_issues(slug: str) -> tuple[str, ...]:
    """Operational pitfalls for ``slug`` — empty tuple if none/uncatalogued."""
    entry = _CATALOG.get(slug)
    return entry.issues if entry else ()


def provider_for(slug: str) -> str:
    """Which provider serves ``slug`` — the single source of provider truth.

    Returns an ``LLMProvider`` *value* (``"openrouter"`` / ``"openai"``), never an enum, so importing the catalog stays free of the
    OpenAI SDK that ``providers/`` drags in. Callers that need the enum do
    ``LLMProvider(provider_for(slug))``.

    An uncatalogued slug gets ``DEFAULT_PROVIDER`` (openrouter, the aggregator).
    """
    entry = _CATALOG.get(slug)
    return entry.provider if entry else DEFAULT_PROVIDER


def races(slug: str) -> bool:
    """Whether ``slug`` should be RACED (parallel legs, first clean wins).

    A property of the MODEL's provider, not of the call.

    **Nothing races today, and that is the correct answer, not an oversight.**
    Racing existed for a since-retired provider, which assigned each request to a random
    network host and so had an 11–57s latency spread with a long tail; two
    staggered legs cut it. Every remaining provider serves from one endpoint at predictable latency,
    where a second leg doubles the bill and buys nothing.

    Kept as a function rather than deleted: it is the one place that decides,
    and a provider with a latency tail may appear again.
    """
    return False


def recommend(role: ModelRole) -> list[str]:
    """Ordered model chain for ``role`` — first is the default primary.

    Empty when the role has no curated recommendation yet; callers
    should treat that as "decide explicitly", never as "no models".
    """
    return list(_RECOMMENDED.get(role, ()))


def all_models() -> dict[str, ModelTraits]:
    """The whole catalog, keyed by slug (read-only copy)."""
    return dict(_CATALOG)
