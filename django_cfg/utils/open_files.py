"""Room for open files: raise the limit when a server starts, and say it before the last one is gone.

Docker gives a process 1024 open files unless told otherwise, and lets it take many more by itself. Each connection is
one. When they run out every request fails, and so does the message that should say so.
"""

from __future__ import annotations

import errno
import logging
import os

logger = logging.getLogger("django_cfg.open_files")

WANTED = 65536
ALARM_AT, CALM_AT = 0.8, 0.6


def _limits() -> tuple[int, int] | None:
    """(soft, hard), or None where the system has no such limit."""
    try:
        import resource
    except ImportError:  # Windows
        return None
    soft, hard = resource.getrlimit(resource.RLIMIT_NOFILE)
    endless = resource.RLIM_INFINITY
    return (WANTED * 16 if soft == endless else soft), (WANTED * 16 if hard == endless else hard)


def raise_limit() -> None:
    """Up to WANTED or what the system allows; never down. Needs no rights. A failure leaves everything as it was."""
    limits = _limits()
    if limits is None:
        return
    soft, hard = limits
    target = min(hard, WANTED)
    if soft >= target:
        return
    import resource

    try:
        resource.setrlimit(resource.RLIMIT_NOFILE, (target, resource.getrlimit(resource.RLIMIT_NOFILE)[1]))
    except (OSError, ValueError) as exc:
        logger.warning("The limit of open files stays at %s: %s", soft, exc)
        return
    logger.info("Limit of open files raised from %s to %s", soft, target)


def count_open() -> int | None:
    """How many files this process holds; None where it cannot be read."""
    for folder in ("/proc/self/fd", "/dev/fd"):
        try:
            return len(os.listdir(folder)) - 1  # the folder itself was open while it was read
        except OSError as exc:
            if exc.errno in (errno.EMFILE, errno.ENFILE):
                limits = _limits()
                return limits[0] if limits else None
    return None


class FilesWatch:
    def __init__(self) -> None:
        self.reported = False

    def look(self, held: int | None, limit: int | None) -> None:
        if held is None or not limit:
            return
        if held >= limit * ALARM_AT and not self.reported:
            self.reported = True
            logger.error(
                "Process %s holds %s open files of %s allowed. At the limit every request fails. A wave of slow outside "
                "requests, or files and connections that are never closed.", os.getpid(), held, limit,
            )
        elif held < limit * CALM_AT and self.reported:
            self.reported = False
            logger.warning("Process %s holds %s open files of %s again", os.getpid(), held, limit)

    def look_now(self) -> None:
        limits = _limits()
        self.look(count_open(), limits[0] if limits else None)
