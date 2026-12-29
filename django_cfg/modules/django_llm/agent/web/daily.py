"""How many pages a day: for a person, for a site, for the whole project. In the shared cache; when it does not answer, nothing is opened.

`chat.limits.TokenBreaker` lets everything through when the cache is down. Here that would make this server a tool for asking others' sites without end.
"""

from __future__ import annotations

import hashlib
import logging
from typing import Literal

from asgiref.sync import sync_to_async
from django.utils import timezone

log = logging.getLogger(__name__)

PERSON_DAY = 100
SITE_DAY = 500  # one host, all people together
PROJECT_DAY = 3_000

Refusal = Literal["person", "site", "project", "cache"]


def _count(what: str, of: str, limit: int) -> bool:
    from django.core.cache import cache

    day = timezone.now().strftime("%Y%m%d")
    key = f"django_cfg:web:day:{day}:{what}:{hashlib.sha256(of.encode()).hexdigest()[:32]}"
    cache.add(key, 0, timeout=26 * 3600)
    return cache.incr(key) <= limit


def _take(person: str, host: str) -> Refusal | None:
    try:
        if person and not _count("person", person, PERSON_DAY):
            return "person"
        if not _count("site", host, SITE_DAY):
            return "site"
        return None if _count("project", "", PROJECT_DAY) else "project"
    except Exception as exc:  # noqa: BLE001 - a cache that is away, or one that keeps nothing: nobody counts, so nobody opens
        log.warning("web reader: the pages of the day cannot be counted (%s), nothing is opened", type(exc).__name__)
        return "cache"


async def take_a_page(person: str, host: str) -> Refusal | None:
    """Counts one page before it is asked for. None: go on."""
    return await sync_to_async(_take)(person, host)


__all__ = ["PERSON_DAY", "PROJECT_DAY", "SITE_DAY", "take_a_page"]
