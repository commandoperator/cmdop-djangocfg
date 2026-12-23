"""The sign of life of a running answer: a killed server is noticed within seconds, not after the longest run a kind allows.

The process that writes an answer leaves the time on Django's cache every `BEAT_S`, from a thread of its own: a tool that blocks
the event loop does not silence it. An answer whose last sign is older than `DEAD_S`, and is still the same one `CONFIRM_S` after
somebody first saw that, has lost its process: whoever looks at it (a reader that reconnects, the next question, the reaper)
closes it as `error`, and the person can ask again. The second look is for a cache that was away: when it comes back its last
sign is old, and the living process needs a moment to leave a new one.

Only signs that STOPPED count. No sign at all says nothing (no cache, one that the workers do not share, an answer still reading
its files): then the age of the row decides, as before (`stale_run_seconds`). A live answer closed by mistake loses nothing:
its run writes the real result over the guess when it ends.
"""

from __future__ import annotations

import logging
import threading
import time
import uuid
from collections.abc import AsyncIterator
from typing import Any

log = logging.getLogger(__name__)

BEAT_S = 2.0
DEAD_S = 8.0
CONFIRM_S = 4.0  # longer than a beat
KEEP_S = 900  # a dead answer's last sign must outlive the time until somebody looks
MAX_S = 900.0  # a run that nobody closed does not beat for ever


class Pulse:
    """On a Django cache (default: `django.core.cache.cache`). A cache that fails is no sign, never an error of the answer."""

    def __init__(self, cache: Any = None, prefix: str = "chat-pulse:", *, beat_s: float = BEAT_S, dead_s: float = DEAD_S, confirm_s: float = CONFIRM_S) -> None:
        self._cache = cache
        self._prefix = prefix
        self.beat_s = beat_s
        self.dead_s = dead_s
        self.confirm_s = confirm_s

    def _backend(self) -> Any:
        if self._cache is not None:
            return self._cache
        from django.core.cache import cache

        return cache

    def beat(self, message_id: uuid.UUID) -> None:
        self._backend().set(self._prefix + str(message_id), time.time(), KEEP_S)

    def stop(self, message_id: uuid.UUID) -> None:
        self._backend().delete(self._prefix + str(message_id))

    def stopped(self, message_id: uuid.UUID) -> bool:
        """True only for an answer that gave signs and gives none any more, on the second look."""
        key, now = self._prefix + str(message_id), time.time()
        try:
            last = self._backend().get(key)
            if not isinstance(last, (int, float)) or now - last <= self.dead_s:
                return False
            seen = self._backend().get(f"{key}:silent")
            if isinstance(seen, (list, tuple)) and len(seen) == 2 and seen[0] == last:
                return now - seen[1] >= self.confirm_s
            self._backend().set(f"{key}:silent", (last, now), KEEP_S)
        except Exception:  # noqa: BLE001 - the cache is away: that is no news about the answer
            return False
        return False

    async def during(self, stream: AsyncIterator[str], message_id: uuid.UUID) -> AsyncIterator[str]:
        """`stream`, with signs of life beside it for as long as it is open."""
        over = threading.Event()
        thread = threading.Thread(target=self._beating, args=(message_id, over), name="django-llm-chat-pulse", daemon=True)
        thread.start()
        try:
            async for chunk in stream:
                yield chunk
        finally:
            try:
                await stream.aclose()  # closes the row; still alive while it does
            finally:
                over.set()

    def _beating(self, message_id: uuid.UUID, over: threading.Event) -> None:
        from django.db import connections

        until = time.monotonic() + MAX_S
        while True:
            try:
                self.beat(message_id)
            except Exception as exc:  # noqa: BLE001 - no sign: the age of the row decides
                log.debug("chat: no sign of life for %s (%s)", message_id, type(exc).__name__)
            if over.wait(self.beat_s) or time.monotonic() > until:
                break
        try:
            self.stop(message_id)
        except Exception:  # noqa: BLE001 - it expires on its own
            log.debug("chat: the sign of life of %s was left to expire", message_id)
        connections.close_all()  # this thread's own (a cache in the database)


__all__ = ["Pulse"]
