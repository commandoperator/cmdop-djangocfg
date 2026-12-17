"""Count and name the requests the collect endpoint accepts and does not write.

The endpoint answers 202 to everything (a bot told it was filtered adjusts), so a
drop is invisible to the caller by design. This makes it visible to the operator:

* one counter row per (UTC day, domain, reason) in the database, not the cache:
  a cache counter splits per worker under ``LocMemCache``, and the module runs no
  extra process;
* counts gather in a per-process buffer and reach the database as one
  ``count = count + n`` per key, when a later drop finds the buffer older than
  ``FLUSH_EVERY_SECONDS`` or holding ``FLUSH_AT`` drops. A bot flood then costs at
  most one write per key per worker per interval, not one per request. Only drop
  paths flush, so a request that writes events never waits on it. Counts still in
  a buffer when a worker is killed are lost: acceptable for diagnostics;
* one INFO line per reason per minute per worker, with the browser family and the
  ``Origin`` host; never the IP, the full user agent or the body.

``record_drop`` never raises: analytics must not take down the page it measures.
"""

from __future__ import annotations

import atexit
import logging
import threading
import time
from datetime import timedelta
from urllib.parse import urlsplit

from django.db import IntegrityError, transaction
from django.db.models import F
from django.utils import timezone

from ..models import AnalyticsIngestDrop, AnalyticsSite, DropReason
from . import useragent

logger = logging.getLogger("django_cfg.analytics")

RETENTION_DAYS = 90
LOG_EVERY_SECONDS = 60
FLUSH_EVERY_SECONDS = 10.0
FLUSH_AT = 100
_FIELD_LIMIT = 100

_Key = tuple  # (day, domain, reason)


class _DropBuffer:
    """Counts of one process, written to the database in batches. Thread-safe."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._pending: dict[_Key, list] = {}  # key -> [count, last_seen]
        self._size = 0
        self._opened_at: float | None = None

    def add(self, key: _Key, seen) -> bool:
        """Count one drop; ``True`` when the buffer is due to be written."""
        now = time.monotonic()
        with self._lock:
            entry = self._pending.get(key)
            if entry is None:
                self._pending[key] = [1, seen]
            else:
                entry[0] += 1
                entry[1] = seen
            self._size += 1
            if self._opened_at is None:
                self._opened_at = now
            return self._size >= FLUSH_AT or now - self._opened_at >= FLUSH_EVERY_SECONDS

    def take(self) -> dict[_Key, list]:
        """Hand over everything counted so far and start an empty buffer."""
        with self._lock:
            pending, self._pending = self._pending, {}
            self._size = 0
            self._opened_at = None
        return pending

    def flush(self) -> None:
        """Write what is pending: one ``count = count + n`` per key. Outside the lock, so drops keep counting."""
        for (day, domain, reason), (count, seen) in self.take().items():
            _write(day, domain, reason, count, seen)


_buffer = _DropBuffer()

_last_logged: dict[str, float] = {}
_log_lock = threading.Lock()


def record_drop(
    reason: DropReason | str,
    *,
    domain: str = "",
    user_agent: str = "",
    origin: str = "",
    known_site: bool = False,
) -> None:
    """Count one dropped request and, at most once a minute per reason, log it.

    ``domain`` is stored only when ``known_site`` is true: an unknown domain is
    attacker-controlled and would make the table unbounded. It is still logged.
    """
    reason = DropReason(reason)
    try:
        now = timezone.now()
        key = (now.date(), domain.strip().lower() if known_site else "", reason)
        if _buffer.add(key, now):
            _buffer.flush()
    except Exception:  # noqa: BLE001 - counting is best effort, the 202 is not
        logger.debug("Analytics: could not count a dropped request", exc_info=True)
    try:
        _log(reason, domain, user_agent, origin)
    except Exception:  # noqa: BLE001, S110 - a failing log line has nowhere else to be logged
        pass


def site_state(domain: str) -> str | None:
    """``"active"`` / ``"inactive"`` for a known site, ``None`` for an unknown one or on any error. Never raises."""
    domain = (domain or "").strip().lower()
    if not domain:
        return None
    try:
        with transaction.atomic():
            active = AnalyticsSite.objects.filter(domain=domain).values_list("is_active", flat=True).first()
    except Exception:  # noqa: BLE001
        return None
    if active is None:
        return None
    return "active" if active else "inactive"


def flush_pending() -> None:
    """Write this process's pending counts now (tests, shutdown). Never raises."""
    try:
        _buffer.flush()
    except Exception:  # noqa: BLE001
        logger.debug("Analytics: could not write dropped-request counts", exc_info=True)


def _write(day, domain: str, reason: DropReason, count: int, seen) -> None:
    """Add ``count`` to one (day, domain, reason) row. Additive, so several workers' buffers sum correctly."""
    key = {"day": day, "domain": domain, "reason": reason}
    # A savepoint of its own: the view may run inside ATOMIC_REQUESTS, and a failed
    # statement must not poison the caller's transaction.
    with transaction.atomic():
        if AnalyticsIngestDrop.objects.filter(**key).update(count=F("count") + count, last_seen=seen):
            return
    try:
        with transaction.atomic():
            AnalyticsIngestDrop.objects.create(**key, count=count, last_seen=seen)
    except IntegrityError:
        # Another worker created the row first; the unique key settles it.
        with transaction.atomic():
            AnalyticsIngestDrop.objects.filter(**key).update(count=F("count") + count, last_seen=seen)
        return
    # The first row of a (day, domain, reason): the cheap moment to forget old days.
    with transaction.atomic():
        AnalyticsIngestDrop.objects.filter(day__lt=day - timedelta(days=RETENTION_DAYS)).delete()


def _log(reason: DropReason, domain: str, user_agent: str, origin: str) -> None:
    now = time.monotonic()
    with _log_lock:
        last = _last_logged.get(reason)
        if last is not None and now - last < LOG_EVERY_SECONDS:
            return
        _last_logged[reason] = now
    browser = useragent.parse(user_agent)[0] if user_agent else ""
    logger.info(
        "Analytics: dropped a collect request: reason=%s site=%s browser=%s origin=%s "
        "(at most one line a minute per reason; counts are on the analytics dashboard)",
        reason.value,
        _clip(domain) or "-",
        _clip(browser) or "-",
        _clip(_host(origin)) or "-",
    )


def _host(origin: str) -> str:
    if not origin:
        return ""
    try:
        return urlsplit(origin).hostname or ""
    except ValueError:
        return ""


def _clip(value: str) -> str:
    return (value or "")[:_FIELD_LIMIT]


def drop_summary(*, since, until) -> list[dict]:
    """Dropped requests per (domain, reason) between two UTC dates, most first."""
    from django.db.models import Max, Sum

    rows = (
        AnalyticsIngestDrop.objects.filter(day__gte=since, day__lte=until)
        .values("domain", "reason")
        .annotate(total=Sum("count"), last_seen=Max("last_seen"))
        .order_by("-total", "domain", "reason")
    )
    labels = dict(DropReason.choices)
    return [
        {
            "domain": row["domain"],
            "reason": row["reason"],
            "label": labels.get(row["reason"], row["reason"]),
            "count": row["total"],
            "last_seen": row["last_seen"],
        }
        for row in rows
    ]


def _reset_log_window() -> None:
    """Tests: forget when each reason was last logged, and drop any unwritten counts."""
    with _log_lock:
        _last_logged.clear()
    _buffer.take()


# A clean shutdown writes what is left; a killed worker loses it (acceptable for diagnostics).
atexit.register(flush_pending)


__all__ = [
    "record_drop",
    "flush_pending",
    "drop_summary",
    "site_state",
    "RETENTION_DAYS",
    "LOG_EVERY_SECONDS",
    "FLUSH_EVERY_SECONDS",
    "FLUSH_AT",
]
