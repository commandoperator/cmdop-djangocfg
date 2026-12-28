"""How many rows of lists one visitor may take in an hour. Used by `DefaultPagination`.

Rows and not requests: a copy of a catalogue costs what it takes, a page read by a person next to nothing, a single record nothing. Two parallel
requests at the edge of the budget may both pass; it bounds a copy and is no quota that somebody pays for.
"""

from __future__ import annotations

import ipaddress
import logging
import time
from typing import Any, Optional

from django.core.cache import cache
from rest_framework.exceptions import Throttled

from django_cfg.core.cache_outage import is_cache_outage
from django_cfg.core.edge import _in, _networks, get_client_ip, get_edge_config, get_verified_visitor, parse_ip

logger = logging.getLogger(__name__)

HOUR = 3600


class TooManyRows(Throttled):
    """429 with `Retry-After` and a code, so that a program can tell it from a limit of requests."""

    default_code = "too_many_rows"

    def __init__(self, limit: int, wait: int):
        super().__init__(wait)
        self.detail = {"detail": f"Without signing in you may read {limit} rows of lists in an hour. Try again later, or sign in.",
                       "code": self.default_code, "max_rows_per_hour": limit, "retry_after": wait}


def is_counted(request: Any) -> bool:
    """Nobody signed in. A key without a user is a caller of its own, unless the site's server names a visitor beside it: then the key is the site's."""
    if getattr(getattr(request, "user", None), "is_authenticated", False):
        return False
    return getattr(request, "auth", None) is None or get_verified_visitor(request) is not None


def visitor_key(request: Any, free: tuple[str, ...] = ()) -> Optional[str]:
    """Whose budget this is; None for a caller that is not one visitor.

    That is a crawler which the edge has verified, and the site's own server: it renders pages for everybody, so its budget would be spent
    by all visitors together. When the server names the visitor in its signed header, that visitor counts.
    """
    if (visitor := get_verified_visitor(request)) is not None:
        ip = None if visitor.verified_bot else visitor.ip
    elif getattr(getattr(request, "_request", request), "django_cfg_trusted_ssr", False):
        ip = None
    else:
        ip = parse_ip(get_client_ip(request))
        if ip is not None and (not ip.is_global or _in(ip, _networks((*get_edge_config().visitor_sources, *free)))):
            ip = None
    if ip is None:
        return None
    # One home or server has a whole /64 of IPv6 to change addresses in.
    return str(ip) if ip.version == 4 else str(ipaddress.ip_network((ip, 64), strict=False).network_address)


class RowBudget:
    """`check()` before the query, `spend()` after it."""

    def __init__(self, who: str, limit: int, watch_only: bool):
        now = int(time.time())
        self.who, self.limit, self.watch_only = who, limit, watch_only
        self.wait = HOUR - now % HOUR
        self.key = f"django_cfg:rows:{now // HOUR}:{who}"

    def check(self) -> None:
        if (_safely(cache.get, self.key) or 0) < self.limit:
            return
        if _safely(cache.add, f"{self.key}:told", 1, HOUR):  # one line for a visitor and hour
            logger.warning("Rows of lists: %s took its %d of this hour%s", self.who, self.limit, " (watching only)" if self.watch_only else " and is refused")
        if not self.watch_only:
            raise TooManyRows(self.limit, self.wait)

    def spend(self, rows: int) -> None:
        _safely(self._add, max(rows, 1))  # an empty page has cost its query

    def _add(self, rows: int) -> None:
        cache.add(self.key, 0, HOUR)
        try:
            cache.incr(self.key, rows)
        except ValueError:  # gone between the two calls
            pass


def _safely(call: Any, *args: Any) -> Any:
    """A list stays readable while the cache is down: the budget is no reason to close a site."""
    try:
        return call(*args)
    except Exception as exc:
        if not is_cache_outage(exc):
            raise
        return None
