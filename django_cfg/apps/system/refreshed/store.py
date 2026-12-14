"""Read and write refreshed data; keep an in-process copy that follows the row.

- ``read(key)`` / ``write(key, payload)`` / ``record_error(key, message)``: one row, synchronous. They never raise:
  no database, no table yet (before ``migrate``), apps not ready, an async caller: ``read`` answers ``None`` and
  ``write`` answers ``False``, and the caller falls back (bundled seed, the copy it holds).
- ``Slot(key, check_interval)``: the process's copy of one row. ``get()`` answers from memory. At most every
  ``check_interval`` seconds it looks at the row again, in a background thread when it already holds a copy, so a
  request never waits on that query. The first call of a process reads synchronously, unless an event loop runs on
  the caller's thread.

A request never fetches anything from the network here: the scheduled jobs (``tasks.py``) do.
"""

from __future__ import annotations

import hashlib
import json
import logging
import threading
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Optional

logger = logging.getLogger(__name__)

#: The LLM price catalogue (OpenRouter models), written by ``llm_models_refresh``.
KEY_LLM_MODELS = "llm.openrouter_models"
#: Cloudflare's edge ranges, written by ``cfg_edge_ranges --refresh``: they decide the client IP.
KEY_EDGE_CLOUDFLARE = "edge.cloudflare_ranges"


@dataclass(frozen=True)
class Snapshot:
    payload: Any
    fetched_at: datetime  # aware, UTC
    source: str = "fetched"
    error: str = ""


def _in_event_loop() -> bool:
    import asyncio

    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return False
    return True


def _ready() -> bool:
    from django.apps import apps

    return apps.ready and not _in_event_loop()


def _aware(moment: datetime) -> datetime:
    """A naive moment is local time (``datetime.now()``)."""
    return moment.astimezone(timezone.utc) if moment.tzinfo else moment.astimezone().astimezone(timezone.utc)


def content_hash(payload: Any) -> str:
    return hashlib.sha256(json.dumps(payload, sort_keys=True, default=str).encode()).hexdigest()


def read(key: str) -> Optional[Snapshot]:
    """The stored row, or ``None`` (no row, or no database to ask)."""
    if not _ready():
        return None
    try:
        from django.db import transaction

        from .models import RefreshedData

        # A savepoint: a missing table must not break the caller's transaction (ATOMIC_REQUESTS).
        with transaction.atomic():
            row = RefreshedData.objects.filter(key=key).only("payload", "fetched_at", "source", "error").first()
    except Exception as exc:  # noqa: BLE001 - no DB, no table, a test without DB access: the caller falls back
        logger.debug("refreshed data %s unavailable: %s", key, exc)
        return None
    if row is None:
        return None
    return Snapshot(row.payload, _aware(row.fetched_at), row.source, row.error)


def write(key: str, payload: Any, *, fetched_at: Optional[datetime] = None, source: str = "fetched") -> bool:
    """Store a good payload (clears the error). ``False`` when there is no database to write to."""
    if not _ready():
        return False
    try:
        from .models import RefreshedData

        RefreshedData.objects.update_or_create(key=key, defaults={
            "payload": payload,
            "fetched_at": _aware(fetched_at or datetime.now(timezone.utc)),
            "source": source,
            "content_hash": content_hash(payload),
            "error": "",
            "error_at": None,
        })
    except Exception as exc:  # noqa: BLE001
        logger.warning("refreshed data %s not stored: %s", key, exc)
        return False
    return True


def record_error(key: str, message: str) -> None:
    """Keep the last failure beside the good payload (no row yet: nothing to annotate)."""
    if not _ready():
        return
    try:
        from .models import RefreshedData

        RefreshedData.objects.filter(key=key).update(error=message[:2000], error_at=datetime.now(timezone.utc))
    except Exception as exc:  # noqa: BLE001
        logger.debug("refreshed data %s error not recorded: %s", key, exc)


class Slot:
    """This process's copy of one row (see the module docstring)."""

    def __init__(self, key: str, check_interval: float):
        self.key = key
        self.check_interval = check_interval
        self.snapshot: Optional[Snapshot] = None
        self._checked_at: Optional[float] = None
        self._lock = threading.Lock()
        self._thread: Optional[threading.Thread] = None

    def get(self) -> Optional[Snapshot]:
        now = time.monotonic()
        if self._checked_at is None and self.snapshot is None and _ready():
            self.check()
        elif self._checked_at is None or now - self._checked_at >= self.check_interval:
            self._check_in_background()
        return self.snapshot

    def check(self) -> Optional[Snapshot]:
        """Look at the row now, on this thread; adopt it when it is newer than the copy held."""
        self._checked_at = time.monotonic()
        row = read(self.key)
        if row is not None:
            self.adopt(row)
        return self.snapshot

    def adopt(self, row: Snapshot) -> bool:
        with self._lock:
            if self.snapshot is not None and row.fetched_at <= self.snapshot.fetched_at:
                return False
            self.snapshot = row
            return True

    def reset(self) -> None:
        """Forget the copy (tests)."""
        with self._lock:
            self.snapshot = None
            self._checked_at = None

    def _check_in_background(self) -> None:
        with self._lock:
            if self._thread is not None and self._thread.is_alive():
                return
            self._checked_at = time.monotonic()
            self._thread = threading.Thread(target=self._background, name=f"refreshed:{self.key}", daemon=True)
        self._thread.start()

    def _background(self) -> None:
        try:
            from django.db import connections

            try:
                self.check()
            finally:
                connections.close_all()  # this thread's own connections only
        except Exception as exc:  # noqa: BLE001
            logger.debug("refreshed data %s background check failed: %s", self.key, exc)
