"""Say it aloud when a process has no database connection left to give, or soon no open file.

Requests that wait for the pool look like a slow site, and the process still counts as running. One thread per process
looks at its pools each second; it opens nothing and asks the database nothing.
"""

from __future__ import annotations

import logging
import os
import threading
import time

from django.db import connections

from django_cfg.utils.open_files import FilesWatch

logger = logging.getLogger("django_cfg.db.pool")

EVERY_S = 1.0
#: Requests wait and nothing is free for this long: not a peak any more.
EMPTY_S = 5.0
#: Open files are counted at every fifth look.
FILES_EVERY = 5

_lock = threading.Lock()
_pid: int | None = None


def _pools() -> dict:
    """The open psycopg pools of this process, by database alias. Never opens one."""
    found = {}
    for alias in connections:
        wrapper = type(connections[alias])
        pool = getattr(wrapper, "_connection_pools", {}).get(alias)
        if pool is not None and hasattr(pool, "get_stats"):
            found[alias] = pool
    return found


class PoolWatch:
    def __init__(self) -> None:
        self.empty_since: dict[str, tuple[float, int, int]] = {}  # when, and the pool's counts of attempts and errors then
        self.reported: set[str] = set()

    def look(self, pools: dict, now: float) -> None:
        for alias, pool in pools.items():
            stats = pool.get_stats()
            waiting, free = stats.get("requests_waiting", 0), stats.get("pool_available", 0)
            if waiting and not free:
                size, most = stats.get("pool_size", 0), stats.get("pool_max", 0)
                tried, failed = stats.get("connections_num", 0), stats.get("connections_errors", 0)
                since, tried_then, failed_then = self.empty_since.setdefault(alias, (now, tried, failed))
                if now - since >= EMPTY_S and alias not in self.reported:
                    self.reported.add(alias)
                    if size < most or failed > failed_then:
                        # The size counts the one that is being opened, so "all given out" would send the reader to the wrong place.
                        logger.error(
                            "New database connections do not open: none free for %.0f s in process %s, pool %r stands at %s of max %s, %s requests wait. "
                            "%s attempts in that time, %s failed. Look at the database or its pooler first: its limit of connections, its load, the network.",
                            now - since, os.getpid(), alias, size, most, waiting, tried - tried_then, failed - failed_then,
                        )
                        continue
                    logger.error(
                        "No free database connection for %.0f s in process %s: pool %r has all %s of max %s given out, %s requests wait. "
                        "Slow queries, a pool that is too small, or connections that were never given back.",
                        now - since, os.getpid(), alias, size, most, waiting,
                    )
            else:
                self.empty_since.pop(alias, None)
                if alias in self.reported:
                    self.reported.discard(alias)
                    logger.warning("Pool %r in process %s has free database connections again", alias, os.getpid())

    def run(self) -> None:
        files, looks = FilesWatch(), 0
        while True:
            time.sleep(EVERY_S)
            looks += 1
            if looks % FILES_EVERY == 0:
                try:
                    files.look_now()
                except Exception as exc:  # noqa: BLE001 - as below
                    logger.debug("files watch: %s", type(exc).__name__)
            try:
                self.look(_pools(), time.monotonic())
            except Exception as exc:  # noqa: BLE001 - watching must never hurt the site
                logger.debug("pool watch: %s", type(exc).__name__)


def watch_pools() -> None:
    """Start the watch once per process (again in a forked worker). Costs one comparison afterwards."""
    global _pid
    if _pid == os.getpid():
        return
    with _lock:
        if _pid != os.getpid():
            _pid = os.getpid()
            threading.Thread(target=PoolWatch().run, daemon=True, name="django-cfg-pool-watch").start()
