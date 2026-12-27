"""Alerts by letter (``DjangoConfig.alerts_by_email``), beside Telegram or alone.

Calmer than a chat: a new kind of error at once, the same kind again after an hour, and only so many letters an hour for the
whole project, counted in the shared cache. What was held back stands in the next letter as a number. Browser events and slow
queries send none: anybody can cause the first, and the second is no error.
"""

from __future__ import annotations

import logging
import re
import threading
from hashlib import sha256
from time import time
from typing import TYPE_CHECKING, Dict

from django_cfg.core.utils.background import run_detached

if TYPE_CHECKING:
    from .notify import _BatchEntry

logger = logging.getLogger(__name__)

LETTERS_PER_HOUR = 6
SAME_KIND_SEC = 3600
MAX_LINES = 15
_KINDS = frozenset({"UNHANDLED_EXCEPTION", "SERVER_ERROR", "RQ_FAILURE", "LOG_ERROR"})
_QUERY = re.compile(r"((?:https?://|/)[^\s?\"'<>]*)\?[^\s\"'<>)]*")


def recipients() -> list[str]:
    """Who gets the letters; empty when they are off."""
    try:
        from django_cfg.core.state.registry import get_current_config

        config = get_current_config()
        return list(config.admin_emails) if config and getattr(config, "alerts_by_email", False) else []
    except Exception:  # noqa: BLE001 - never break the capture
        return []


class _Counters:
    """Counts of the project in the shared cache; of this process alone when the cache is away: that is an error to hear of too."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._here: dict[str, tuple[int, float]] = {}

    def add(self, name: str, by: int, ttl: int) -> int:
        """The count after adding."""
        from django.core.cache import cache

        key = f"django_monitor:mail:{name}"
        try:
            cache.add(key, 0, timeout=ttl)
            count = cache.incr(key, by)
            if count is not None:
                return int(count)
        except Exception:  # noqa: BLE001
            pass
        with self._lock:
            now = time()
            count, until = self._here.get(name, (0, 0.0))
            count, until = (count + by, until) if until > now else (by, now + ttl)
            self._here = {k: v for k, v in self._here.items() if v[1] > now} | {name: (count, until)}
            return count

    def take(self, name: str) -> int:
        """The count, and back to nothing."""
        from django.core.cache import cache

        key = f"django_monitor:mail:{name}"
        with self._lock:
            here = self._here.pop(name, (0, 0.0))[0]
        try:
            count = int(cache.get(key) or 0)
            cache.delete(key)
        except Exception:  # noqa: BLE001
            count = 0
        return count + here


_counters = _Counters()


def shared() -> bool:
    """Whether web, worker and scheduler count together."""
    from django.conf import settings
    from django.core.cache import cache

    backend = str(settings.CACHES.get("default", {}).get("BACKEND", "")).lower()
    try:
        cache.set("django_monitor:mail:probe", 1, timeout=10)
        return "redis" in backend and cache.get("django_monitor:mail:probe") == 1
    except Exception:  # noqa: BLE001
        return False


def _kind(key: str) -> str:
    return "kind:" + sha256(key.encode()).hexdigest()[:24]


def deliver(snapshot: Dict[str, "_BatchEntry"]) -> None:
    """Send what is new in one letter, or keep its number for the next one. Never raises and never waits for the mail server."""
    to = recipients()
    entries = {key: entry for key, entry in snapshot.items() if entry.event_type in _KINDS}
    if not to or not entries:
        return
    fresh = {key: entry for key, entry in entries.items() if _counters.add(_kind(key), 1, SAME_KIND_SEC) == 1}
    if fresh and _counters.add(f"hour:{int(time() // 3600)}", 1, 3600) > LETTERS_PER_HOUR:
        _forget(fresh)
        fresh = {}
    again = sum(entry.count for key, entry in entries.items() if key not in fresh)
    if again:
        _counters.add("held", again, 7 * 86400)
    if fresh:
        held = _counters.take("held")
        run_detached(_send, to, fresh, held, name="django-monitor-mail")


def _forget(entries: Dict[str, "_BatchEntry"]) -> None:
    """Nobody heard of these: the next one of the kind is new again."""
    for key in entries:
        _counters.take(_kind(key))


def _send(to: list[str], entries: Dict[str, "_BatchEntry"], held: int) -> None:
    from django_cfg.modules.django_email import DjangoEmailService

    from .log_handler import _emit_local

    _emit_local.in_emit = True  # also a mail backend of the project may log its error: not the next alert
    try:
        DjangoEmailService().send_now(*letter(entries, held), to, log_key="monitor_alert")
    except Exception as exc:  # noqa: BLE001 - a warning: an error here would be the next alert
        logger.warning("django_monitor: the alert letter was not sent: %s", type(exc).__name__)
        _forget(entries)
        _counters.add("held", held + sum(entry.count for entry in entries.values()), 7 * 86400)
    finally:
        _emit_local.in_emit = False


def _clean(text: str, length: int) -> str:
    from .notify import redact_alert

    return " ".join(redact_alert(_QUERY.sub(r"\1", text)).split())[:length]


def letter(entries: Dict[str, "_BatchEntry"], held: int = 0) -> tuple[str, str]:
    """Subject and plain text. No stack, no address, no query string: a mailbox has other readers than the log."""
    from django_cfg.core.state.registry import get_current_config

    config = get_current_config()
    name = " ".join(str(getattr(config, "project_name", "") or "Project").split())
    ordered = sorted(entries.values(), key=lambda entry: -entry.count)
    more = f" and {len(ordered) - 1} more" if len(ordered) > 1 else ""
    lines = [f"{name}: {len(ordered)} new kind(s) of error.", ""]
    for entry in ordered[:MAX_LINES]:
        lines.append(f"[{entry.event_type}] x{entry.count}  {_clean(entry.message, 300)}")
        where = " ".join(part for part in (_clean(entry.api_url, 120), f"key {entry.fingerprint}" if entry.fingerprint else "") if part)
        if where:
            lines.append(f"    {where}")
    if len(ordered) > MAX_LINES:
        lines.append(f"... and {len(ordered) - MAX_LINES} more kinds")
    if held:
        lines += ["", f"Since the last letter {held} more event(s) were held back: repeats, or over the limit."]
    lines += ["", f"The log has all of them. At most {LETTERS_PER_HOUR} letters an hour; the same kind of error at most once an hour."]
    return f"[{name}] {_clean(ordered[0].message, 80)}{more}", "\n".join(lines)
