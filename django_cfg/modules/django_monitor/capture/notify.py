"""
django_monitor.capture.notify — Telegram notifications for monitor events.

Batched alerting: events are accumulated in an in-memory buffer and flushed
as a single Telegram message. A new fingerprint (first occurrence) is flushed
immediately; its repeats come as one line with their number, at most every ten
minutes. With Redis that holds for the whole project, without it for each process. The text is freed of addresses, numbers and secrets first
(``redact_alert``): the chat has other readers than the log.

All functions fail silently — never break the capture flow.

Telegram alerts are on when TelegramConfig is set on DjangoConfig; letters (``mail.py``) when ``alerts_by_email`` is.
"""

from __future__ import annotations

import hashlib
import logging
import re
import threading
from dataclasses import dataclass, field
from time import time
from typing import Any, Callable, Dict, Optional

from django_cfg.core.utils.background import own_connections

from . import mail

logger = logging.getLogger(__name__)

_PRIVATE = tuple((re.compile(pattern), put) for pattern, put in (
    (r"[^\s@<>\"'(),;:=]+@[\w-]+(\.[\w-]+)+", "[email]"),
    (r"\beyJ[\w-]+(\.[\w-]+)*", "[token]"),
    (r"\b(?:sk|rk|whsec)_\w+|\b\w+_secret_\w+", "[secret]"),
    (r"(?i)\b(code|otp|pin|cvc|cvv|password|passwd|token|secret|api[_-]?key|authorization)(\\?[\"']?\s*[:=]\s*\\?[\"']?)(?:bearer\s+)?[^\s\"',;&)}]+", r"\1\2[hidden]"),
    (r"\b(?:\d{4}[ -]){3}\d{1,7}\b", "[number]"),
    (r"\+\d[\d\s().-]{6,}\d", "[number]"),
    (r"(?<![\w-])\d{9,}(?![\w-])", "[number]"),
))


def redact_alert(text: str) -> str:
    """The text without mail addresses, phone and card numbers, codes and tokens. The log keeps what was written."""
    for pattern, put in _PRIVATE:
        text = pattern.sub(put, text)
    return text


_ALERT_EVENT_TYPES = frozenset({"UNHANDLED_EXCEPTION", "SERVER_ERROR", "RQ_FAILURE", "LOG_ERROR", "FRONTEND_ERROR"})
_SLOW_QUERY_ALERT_MS: float = 5000.0


# ─────────────────────────────────────────────────────────────────────────────
# Batch buffer
# ─────────────────────────────────────────────────────────────────────────────

@dataclass
class _BatchEntry:
    event_type: str
    message:    str
    api_url:    str
    count:      int = 1
    first_seen: float = field(default_factory=time)
    # The buffer's dict key is a fingerprint OR a `message[:64]` fallback
    # (see notify_server_event) and the two are indistinguishable once used
    # as a key. This field carries ONLY a real, upstream-computed fingerprint
    # — blank when the caller supplied none — because the alert prints it as
    # a stable join key and a truncated message is not one.
    fingerprint: str = ""
    # The chat has had this error lately: its repeats can wait.
    told: bool = False


class _ProjectMemory:
    """What the whole project has told the chat, in the cache that its processes share.

    Without it every web and worker process sends its own first message for the same error, and its own count of repeats. Without Redis, or while
    it is down, nothing changes: then each process knows only itself, as before.
    """

    KEEP_COUNT_SEC = 24 * 3600
    REST_SEC = 60  # after a failure of the cache: an outage makes many errors, and none of them may wait for the cache again

    def __init__(self) -> None:
        self._rest_until = 0.0

    def _do(self, work: Callable[[Any], Any]) -> Any:
        """None when nobody shares a memory with us."""
        if time() < self._rest_until:
            return None
        try:
            from django.conf import settings
            from django.core.cache import cache

            if "redis" not in str(settings.CACHES.get("default", {}).get("BACKEND", "")).lower():
                return None
            return work(cache)
        except Exception:  # noqa: BLE001 - an alert is worth more than its count
            self._rest_until = time() + self.REST_SEC
            return None

    @staticmethod
    def _key(what: str, key: str) -> str:
        return f"cfgmon:{what}:{hashlib.sha256(key.encode()).hexdigest()[:24]}"  # a key may be a piece of a message

    def may_speak(self, key: str, seconds: int) -> Optional[bool]:
        """True for the one process that tells the chat of this error now; the others may again after ``seconds``."""
        def work(cache):
            name = self._key("told", key)
            if cache.add(name, 1, seconds):
                return True
            # A client that swallows its errors says False while Redis is down: silent only when somebody has really spoken.
            return False if cache.get(name) else None
        return self._do(work)

    def one_more(self, key: str) -> bool:
        def work(cache):
            name = self._key("more", key)
            cache.add(name, 0, self.KEEP_COUNT_SEC)
            return cache.incr(name)  # nothing from a client that swallows its errors: then this process counts
        return bool(self._do(work))

    def take(self, key: str) -> int:
        """How many repeats nobody has told of yet; they are told now."""
        def work(cache):
            name = self._key("more", key)
            count = int(cache.get(name) or 0)
            if count:
                cache.decr(name, count)  # not delete: another process may have added one meanwhile
            return count
        return self._do(work) or 0


class _AlertBatch:
    """Thread-safe in-memory buffer; flushes on timer or on new fingerprint.

    "New" is judged against fingerprints alerted within the last
    ``NEW_FINGERPRINT_TTL_SEC`` — NOT against the current buffer (which is
    cleared on every flush; judging by the buffer would make every repeat
    of the same error flush immediately and defeat batching entirely).
    """

    NEW_FINGERPRINT_TTL_SEC = 600  # one message for the same fingerprint at most every 10 min
    # Anybody can send browser events, each with a new fingerprint. Only so many a minute get a message of their own; the
    # others wait for the next batch. Server events have no such limit.
    BROWSER_MESSAGES_PER_MIN = 5

    def __init__(self) -> None:
        self._lock:    threading.Lock           = threading.Lock()
        self._buffer:  Dict[str, _BatchEntry]   = {}
        self._recent:  Dict[str, float]         = {}
        self._timer:   threading.Timer | None   = None
        self._browser_sent: list[float]         = []
        self._project = _ProjectMemory()

    # ── public ────────────────────────────────────────────────────────────────

    def push(
        self,
        fingerprint: str,
        event_type:  str,
        message:     str,
        api_url:     str,
        real_fingerprint: str = "",
    ) -> None:
        """Add event to buffer; flush immediately if the fingerprint is new.

        ``fingerprint`` is the dedup KEY (possibly a message-derived fallback);
        ``real_fingerprint`` is the upstream-computed one, or blank. Keeping
        them separate is what lets the alert print a join key without ever
        printing a truncated message dressed up as one.
        """
        now = time()
        # Asked outside the lock: the cache is on the network.
        is_new = now - self._recent.get(fingerprint, 0.0) > self.NEW_FINGERPRINT_TTL_SEC
        if is_new and self._project.may_speak(fingerprint, self.NEW_FINGERPRINT_TTL_SEC) is False:
            is_new = False  # another process has told the chat
        shared = not is_new and self._project.one_more(fingerprint)
        untold = self._project.take(fingerprint) if is_new else 0
        with self._lock:
            if fingerprint in self._buffer:
                entry = self._buffer[fingerprint]
                entry.count += 0 if shared else 1 + untold
                entry.told = entry.told and not is_new
            else:
                self._buffer[fingerprint] = _BatchEntry(
                    event_type=event_type,
                    message=message,
                    api_url=api_url,
                    fingerprint=real_fingerprint,
                    first_seen=now,
                    told=not is_new,
                    count=0 if shared else 1 + untold,
                )
            if is_new:
                self._recent[fingerprint] = now
                if len(self._recent) > 500:
                    cutoff = now - self.NEW_FINGERPRINT_TTL_SEC
                    self._recent = {k: v for k, v in self._recent.items() if v > cutoff}
            if is_new and event_type == "FRONTEND_ERROR":
                self._browser_sent = [at for at in self._browser_sent if now - at < 60]
                is_new = len(self._browser_sent) < self.BROWSER_MESSAGES_PER_MIN
                if is_new:
                    self._browser_sent.append(now)
            self._ensure_timer()

        if is_new and _alert_on_new():
            self._flush()

    def flush(self) -> None:
        self._flush()

    # ── internal ──────────────────────────────────────────────────────────────

    def _ensure_timer(self) -> None:
        """Start a flush timer if none is running. Must be called under _lock."""
        if self._timer is None or not self._timer.is_alive():
            interval = _batch_interval()
            self._timer = threading.Timer(interval, own_connections(self._on_timer))
            self._timer.daemon = True
            self._timer.start()

    def _on_timer(self) -> None:
        """Send when something waits that the chat has not had, or repeats have waited long enough; else look again later."""
        with self._lock:
            self._timer = None
            due = any(not e.told or time() - e.first_seen >= self.NEW_FINGERPRINT_TTL_SEC for e in self._buffer.values())
            if self._buffer and not due:
                self._ensure_timer()
        if due:
            self._flush()

    def _flush(self) -> None:
        with self._lock:
            if self._timer and self._timer.is_alive():
                self._timer.cancel()
            self._timer = None
            if not self._buffer:
                return
            snapshot = dict(self._buffer)
            self._buffer.clear()

        # A repeat that is counted for the project: whoever may speak tells the number of all processes. Nobody's turn yet: it waits on.
        for key, entry in list(snapshot.items()):
            if entry.count or not entry.told:
                continue
            turn = self._project.may_speak(key, self.NEW_FINGERPRINT_TTL_SEC)
            entry.count = self._project.take(key) if turn else 0
            if not entry.count:
                del snapshot[key]
                if turn is False:
                    with self._lock:
                        self._buffer.setdefault(key, entry)
                        self._ensure_timer()
        if snapshot:
            _send_batch(snapshot)


_batch = _AlertBatch()


# ─────────────────────────────────────────────────────────────────────────────
# Public entry point
# ─────────────────────────────────────────────────────────────────────────────

def notify_server_event(
    event_type:  str,
    message:     str,
    extra:       dict,
    fingerprint: str = "",
    api_url:     str = "",
    alert_key:   str = "",
) -> None:
    """
    Called from capture after the event is stored — never raises.
    Accumulates in batch; flushes on new fingerprint or timer.

    ``alert_key`` groups events into one alert line. It defaults to
    ``fingerprint`` (or a message prefix); a caller whose fingerprint is
    per-occurrence (browser events carrying ids in the URL) passes a
    normalised key so one failing route is one alert, not one per id.
    """
    try:
        if not _is_alerts_enabled():
            return

        if event_type in _ALERT_EVENT_TYPES:
            _batch.push(
                fingerprint=alert_key or fingerprint or message[:64],
                event_type=event_type,
                message=message,
                api_url=api_url,
                real_fingerprint=fingerprint,
            )
        elif event_type == "SLOW_QUERY":
            elapsed = extra.get("elapsed_ms", 0)
            if elapsed >= _SLOW_QUERY_ALERT_MS:
                _batch.push(
                    fingerprint=fingerprint or f"SLOW_QUERY|{message[:64]}",
                    event_type=event_type,
                    message=f"{message[:200]} ({elapsed:.0f}ms)",
                    api_url=api_url,
                    real_fingerprint=fingerprint,
                )
    except Exception as exc:
        logger.debug("django_monitor: notify_server_event suppressed — %s", exc)


# ─────────────────────────────────────────────────────────────────────────────
# Config helpers
# ─────────────────────────────────────────────────────────────────────────────

def _is_alerts_enabled() -> bool:
    """Alerts are on when Telegram is configured, or letters are switched on."""
    return _by_telegram() or bool(mail.recipients())


def _by_telegram() -> bool:
    try:
        from django_cfg.core.state.registry import get_current_config
        cfg = get_current_config()
        return bool(cfg and getattr(cfg, "telegram", None))
    except Exception:
        return False


def _batch_interval() -> int:
    return 60


def _alert_on_new() -> bool:
    return True


# ─────────────────────────────────────────────────────────────────────────────
# Batch sender
# ─────────────────────────────────────────────────────────────────────────────

_LEVEL_ICON: dict[str, str] = {
    "UNHANDLED_EXCEPTION": "🔴",
    "SERVER_ERROR":        "🔴",
    "RQ_FAILURE":          "🟠",
    "LOG_ERROR":           "🟡",
    "FRONTEND_ERROR":      "🌐",
    "SLOW_QUERY":          "🐢",
}


#: Lines of one message; Telegram takes 4096 characters.
_MAX_LINES = 15


def _send_batch(snapshot: Dict[str, _BatchEntry]) -> None:
    if mail.recipients():
        try:
            mail.deliver(snapshot)
        except Exception as exc:
            logger.debug("django_monitor: the letter was suppressed — %s", exc)
        if not _by_telegram():
            return
    try:
        from django_cfg.modules.django_telegram import send_error
        from django_cfg.modules.django_telegram.formatters import escape_html

        total = sum(e.count for e in snapshot.values())
        lines = [f"<b>{total} event(s)</b>"]
        # Server events first: a flood of browser events must not push them out.
        entries = sorted(snapshot.values(), key=lambda e: (e.event_type == "FRONTEND_ERROR", -e.count))
        for entry in entries[:_MAX_LINES]:
            icon = _LEVEL_ICON.get(entry.event_type, "⚪")
            project = f"  <i>{escape_html(entry.api_url)}</i>" if entry.api_url else ""
            # The fingerprint is computed at capture time and was, until now,
            # used as a buffer key and then discarded — so an operator reading
            # a repeat alert had no stable key to join two occurrences by, and
            # no way to correlate an alert with anything else keyed on the same
            # value. Printing it costs nothing — no store, no retention, and
            # nothing readable: every producer hashes with sha256 and keeps 16
            # hex chars, over an exception signature (request.py:57, rq.py:75,
            # log_handler.py:58) or over SQL with the literals already stripped
            # (slow_query.py:40,81). It is the whole reason this is worth a
            # line: server events are log-only, so the alert is the only place
            # the key can surface at all.
            #
            # Omitted rather than faked when blank. Only the frontend ingest
            # path can produce a blank one (the four server capture sites all
            # stamp unconditionally), and there the honest output is no key —
            # printing the fallback would advertise `message[:64]` as a stable
            # identifier when it changes with every distinct message.
            fp = f"  <code>{escape_html(entry.fingerprint)}</code>" if entry.fingerprint else ""
            lines.append(
                f"{icon} [{entry.event_type}] ×{entry.count} — {escape_html(redact_alert(entry.message)[:120])}{fp}{project}"
            )

        if len(entries) > _MAX_LINES:
            lines.append(f"... and {len(entries) - _MAX_LINES} more kinds; all of them are in the log")
        send_error("\n".join(lines))
    except Exception as exc:
        logger.debug("django_monitor: _send_batch suppressed — %s", exc)
