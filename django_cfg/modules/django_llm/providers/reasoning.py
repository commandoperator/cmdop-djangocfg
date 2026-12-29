"""Reasoning-model token floor.

A model that reasons before answering spends part of ``max_tokens`` on a hidden
pass that never reaches ``content``. Under-budget it returns an empty
``content`` with ``finish_reason: "length"`` -- which reads as a model that
answered with nothing rather than one that was cut off, and every attempt is
billed. ``REASONING_MIN_MAX_TOKENS`` is the floor; ``min_max_tokens_for()``
applies it.

Keyed by the model SLUG FAMILY (``gpt-5``, ``o1-``...), not by provider or
alias: ``openai/gpt-4o-mini`` on the same endpoint needs no floor. Extend
``_REASONING_MODEL_MARKERS`` for a new family.
"""

from __future__ import annotations

import copy
from collections.abc import Mapping
from typing import Any, Final

from ..catalog.models import traits

#: Floor for ``max_tokens`` on any model that reasons before answering.
#:
#: Measured 2026-09-03 on the dedup adjudicator's real payload against
#: ``openai/gpt-5-nano``: 300 and 800 both returned empty ``content`` with
#: ``finish_reason="length"``; 2000 answered.
REASONING_MIN_MAX_TOKENS: Final = 2000

#: Model-name fragments that identify a reasoning family. Matched on the id, so
#: ``openai/gpt-5-nano`` and a bare ``gpt-5-mini`` both hit.
_REASONING_MODEL_MARKERS: Final = ("gpt-5", "gpt-6", "o1-", "o3-", "o4-")


def is_reasoning_model(model: str | None) -> bool:
    """Whether ``model`` spends budget on a hidden pass before ``content``."""
    if not model:
        return False
    name = model.lower()
    return any(marker in name for marker in _REASONING_MODEL_MARKERS)


def thinking_off(model: str | None, body: Mapping[str, Any] | None) -> bool:
    """Whether a request to ``model`` with these extra fields is answered without the hidden pass: it was switched off, and the model allows that."""
    reasoning = (body or {}).get("reasoning")
    if not isinstance(reasoning, Mapping) or not (reasoning.get("enabled") is False or reasoning.get("effort") == "none"):
        return False
    known = traits(model or "") or traits(f"openai/{model}")
    return known is None or known.reasoning_disablable


def openai_effort(model: str | None, body: Mapping[str, Any] | None) -> str | None:
    """OpenRouter's ``reasoning`` as api.openai.com takes it (``reasoning_effort``); None: send nothing. ``none`` goes only to a model that is known
    to accept it, others refuse the request."""
    reasoning = (body or {}).get("reasoning")
    if not isinstance(reasoning, Mapping):
        return None
    if reasoning.get("enabled") is False or reasoning.get("effort") == "none":
        known = traits(model or "") or traits(f"openai/{model}")
        return "none" if known is not None and known.reasoning and known.reasoning_disablable else None
    return reasoning.get("effort") or None


def with_needs(needs: Mapping[str, Any] | None, asked: Mapping[str, Any] | None) -> dict[str, Any] | None:
    """The request fields a model needs in a task, under those the caller asked for: the caller's win, whichever way they name the effort."""
    if not needs:
        return asked  # type: ignore[return-value]  # as it was given, None too
    own = dict(asked or {})
    return {**{name: copy.deepcopy(value) for name, value in needs.items() if not (name == "reasoning" and "reasoning_effort" in own)}, **own}


def min_max_tokens_for(model: str | None, requested: int, body: Mapping[str, Any] | None = None) -> int:
    """Raise ``requested`` to the floor when ``model`` reasons before answering; not when the request (``body``) switches that off.

    Unchanged for everything else -- inflating a ceiling that is doing its job
    only hides genuine over-long output.
    """
    if is_reasoning_model(model) and not thinking_off(model, body):
        return max(requested, REASONING_MIN_MAX_TOKENS)
    return requested
