"""One finished model request of an agent, booked in the spend ledger at its price.

`DjangoConfig.llm.daily_budget_usd` counts a call of unknown cost as `unpriced_call_usd` (one cent), so that it is never free. Agent
requests used to be booked that way always, before their usage was known: a cheap model with a few tool calls spent a project's
day many times over. The provider sends no price on this plane, but the tokens are known, and the catalogue has the price.

The price is looked up on a thread of its own: the event loop waits for nothing, and a slow catalogue does not hold up the ledger,
which the budget check reads.
"""

from __future__ import annotations

import logging
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any

from django_cfg.core.utils.background import own_connections
from django_cfg.modules.django_llm import governance
from django_cfg.modules.django_llm.agent.runtime.cost import price_run

log = logging.getLogger(__name__)

FETCH_AGAIN_S = 600.0
_pricing = ThreadPoolExecutor(max_workers=1, thread_name_prefix="llm-pricing")
_fetched_at = float("-inf")


def _price(usage: Any, model: str, catalogue: bool) -> float | None:
    global _fetched_at
    known = getattr(usage, "cost", None)
    if known is not None:
        return float(known)
    if not catalogue or not (getattr(usage, "input_tokens", 0) or getattr(usage, "output_tokens", 0)):
        return None  # nobody may look, or it was cut off before it reported anything
    cost = price_run(usage, model, offline=True).cost_usd
    if cost is None and time.monotonic() - _fetched_at > FETCH_AGAIN_S:  # a cold catalogue: ask for it, but not on every request
        _fetched_at = time.monotonic()
        cost = price_run(usage, model).cost_usd
    return cost


def book_request(purpose: str, model: str, usage: Any, *, catalogue: bool = True) -> None:
    """Never raises and never waits. ``catalogue=False``: only ``usage.cost`` counts, no price is looked up."""
    if not governance.records_spend():
        return

    def write() -> None:
        cost = None
        try:
            cost = _price(usage, model, catalogue)
        except Exception:  # noqa: BLE001 - counted as a call of unknown cost
            log.exception("spend: could not price a request to %s", model)
        governance.record_spend(purpose, cost, "estimate", wait=False)

    try:
        _pricing.submit(own_connections(write))
    except RuntimeError:  # the interpreter is going down
        log.debug("spend: a request to %s was not booked", model)


def drain(timeout: float = 5.0) -> None:
    """Wait until everything booked so far is written (tests, a trial script)."""
    from django_cfg.modules.django_llm import spend

    _pricing.submit(lambda: None).result(timeout=timeout)
    spend.drain(timeout)


__all__ = ["book_request", "drain"]
