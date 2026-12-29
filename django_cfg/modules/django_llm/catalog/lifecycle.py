"""Offline model shutdown gate; never infer retirement from an unknown slug.

Only provider-announced exact API model IDs and their dated snapshots appear
here. Catalog verdicts are historical evidence; this gate checks whether the
provider may still accept a selected model at dispatch time.
"""
from __future__ import annotations

from collections.abc import Iterable, Mapping
from datetime import date, datetime, timezone
from typing import Final

DECEMBER_11_SHUTDOWN = date(2026, 12, 11)
# Exact entries from the provider's public December 11 notice, never a
# wildcard over all GPT-5 or o3 prefixes. GPT-5.1, o3-mini and unknown
# dated variants have different contracts and must not be guessed retired.
_SHUTDOWN_IDS = frozenset({
    "gpt-5", "gpt-5-2025-08-07",
    "gpt-5-mini", "gpt-5-mini-2025-08-07",
    "gpt-5-nano", "gpt-5-nano-2025-08-07",
    "gpt-5-pro", "gpt-5-pro-2025-10-06",
    "o3", "o3-2025-04-16",
    "o3-pro", "o3-pro-2025-06-10",
})
#: OpenAI's notice of 14 October 2026; the router names the same day for it.
_ENDS: Final[Mapping[str, date]] = {
    **dict.fromkeys(_SHUTDOWN_IDS, DECEMBER_11_SHUTDOWN),
    **dict.fromkeys(("gpt-4.1-mini", "gpt-4.1-mini-2025-04-14"), date(2027, 1, 14)),
}
#: Same notice, same day, but not refused: on 2026-12-29 the router names no end for these and also serves them from Azure, where
#: `gpt-4.1-nano` still answers two months after OpenAI ended it. With an OpenAI key of your own they do end.
_ENDS_AT_VENDOR: Final[Mapping[str, date]] = {
    **dict.fromkeys(("gpt-4o", "gpt-4o-2024-08-06", "gpt-4o-2024-11-20", "gpt-4o-mini", "gpt-4o-mini-2024-07-18"), date(2027, 1, 14)),
    **dict.fromkeys(("gpt-4.1-nano", "gpt-4.1-nano-2025-04-14"), date(2026, 10, 23)),
}


class ModelRetiredError(ValueError):
    """The exact selected provider model has passed its announced shutdown."""


def utc_today() -> date:
    return datetime.now(timezone.utc).date()


def retiring_on(model: str) -> date | None:
    """The day from which a call to ``model`` is refused here."""
    return _ENDS.get(model.removeprefix("openai/")) if isinstance(model, str) else None


def announced_end(model: str) -> date | None:
    """The day its vendor ends ``model``, also when the router may go on serving it: a chain has to be free of it before that."""
    return retiring_on(model) or (_ENDS_AT_VENDOR.get(model.removeprefix("openai/")) if isinstance(model, str) else None)


def ensure_active_models(models: Iterable[str], *, today: date | None = None) -> None:
    """Fail before any API call, cache hit or paid ledger entry after shutdown.

    Tests supply an exact UTC date; production reads UTC at every use, so a
    pre-shutdown cached runtime override cannot survive across midnight.
    """
    observed = today if today is not None else utc_today()
    for model in models:
        cutoff = retiring_on(model)
        if cutoff is not None and observed >= cutoff:
            raise ModelRetiredError(
                f"{model!r} retired on {cutoff.isoformat()} UTC; "
                "select a qualified currently supported provider/model"
            )
