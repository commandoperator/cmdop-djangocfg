"""A chat with `spend` answers nobody once its allocation has ended or is spent. This says so beforehand.

Only the rows that the settings name are looked at: a replaced one is no longer named, and a disabled one was switched off by somebody.
"""

from __future__ import annotations

import logging
from datetime import datetime, timedelta
from typing import NamedTuple

logger = logging.getLogger(__name__)

DAYS_AHEAD = (30, 7)
SPENT_PERCENT = 80
_SAID_FOR = 60 * 60 * 24 * 40


class Trouble(NamedTuple):
    key: str  # one alarm for each
    text: str


def _named(config) -> list[tuple[str, object]]:
    if not config.enabled or config.spend is None:
        return []
    rows = [("spend", config.spend.allocation_id)]
    if config.visitor_spend is not None:
        rows.append(("visitor_spend", config.visitor_spend.allocation_id))
    return rows


def troubles(config, now: datetime | None = None) -> list[Trouble]:
    from django.utils import timezone

    from .spend_models import ChatSpendAllocation

    now = now or timezone.now()
    out: list[Trouble] = []
    for name, pk in _named(config):
        row = ChatSpendAllocation.objects.filter(pk=pk).first()
        if row is None:
            out.append(Trouble(f"{pk}:missing", f"ChatConfig.{name}: the allocation it names is not in the database, so the chat gives no answers."))
            continue
        if not row.enabled:
            continue
        if row.expires_at is not None:
            left = row.expires_at - now
            step = next((days for days in sorted(DAYS_AHEAD) if left <= timedelta(days=days)), None)
            if left <= timedelta(0):
                out.append(Trouble(f"{pk}:ended", f"ChatConfig.{name}: the allocation ended on {row.expires_at:%Y-%m-%d %H:%M %Z}, and the chat gives no answers."))
            elif step is not None:
                out.append(Trouble(
                    f"{pk}:{step}",
                    f"ChatConfig.{name}: the allocation ends on {row.expires_at:%Y-%m-%d %H:%M %Z}, in {left.days} days. From then on the chat gives no answers: "
                    "make a new allocation and name it in the settings.",
                ))
        if row.ceiling_micro_usd and row.spent_micro_usd * 100 >= row.ceiling_micro_usd * SPENT_PERCENT:
            out.append(Trouble(
                f"{pk}:spent",
                f"ChatConfig.{name}: {row.spent_micro_usd * 100 // row.ceiling_micro_usd} % of the allocation is spent "
                f"({row.spent_micro_usd / 1_000_000:.2f} of {row.ceiling_micro_usd / 1_000_000:.2f} USD). When all of it is, the chat gives no answers.",
            ))
    return out


def ring(config, now: datetime | None = None) -> int:
    """An error in the log for each trouble that was not told yet; the monitor carries it on. Returns how many."""
    from django.core.cache import cache

    told = 0
    for trouble in troubles(config, now):
        if cache.add(f"cfg_chat:spend_watch:{trouble.key}", 1, _SAID_FOR):
            logger.error("%s", trouble.text)
            told += 1
    return told
