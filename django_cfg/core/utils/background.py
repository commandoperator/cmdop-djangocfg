"""Work that must not hold up the request, and must not be lost with the process either.

A daemon thread is killed when its process ends. A web server lives long enough; an RQ job's process ends the moment the
job returns, and a management command soon after. Letters handed to a daemon thread there were never sent, without an
error.
"""

from __future__ import annotations

import functools
import sys
import threading
from collections.abc import Callable
from typing import Any


def in_rq_job() -> bool:
    """Inside a job. Its process leaves with ``os._exit``, which waits for no thread."""
    rq = sys.modules.get("rq")
    if rq is None:
        return False
    try:
        return rq.get_current_job() is not None
    except Exception:  # noqa: BLE001 - Redis away, or rq changed: it is not known to be a job
        return False


def own_connections(work: Callable[..., Any]) -> Callable[..., Any]:
    """``work`` for a thread of its own: its database connections go back when it ends. Nobody else closes them, and a
    pool counts a connection whose thread is gone as given out for ever."""

    @functools.wraps(work)
    def run(*args: Any, **kwargs: Any) -> Any:
        try:
            return work(*args, **kwargs)
        finally:
            from django.db import connections

            connections.close_all()  # this thread's only

    return run


def release_connections() -> None:
    """Between two pieces of work of a thread that lives on, and before a view waits for a file, a remote address or a model.

    With a pool every connection goes back at once: a pool requires CONN_MAX_AGE = 0. Leaves a connection inside a transaction alone."""
    from django.db import connections

    for connection in connections.all(initialized_only=True):
        if not connection.in_atomic_block:  # Django's own helper would drop the connection under a TestCase
            connection.close_if_unusable_or_obsolete()


def run_detached(work: Callable[..., Any], *args: Any, name: str) -> threading.Thread | None:
    """Run ``work`` beside the caller; inside an RQ job, in place. Returns the thread, or None when it is done already.

    The thread is not a daemon: a command or a server that stops waits for it (a mail server's timeout at most).
    """
    if in_rq_job():
        work(*args)
        return None
    thread = threading.Thread(target=own_connections(work), args=args, daemon=False, name=name)
    try:
        thread.start()
    except RuntimeError:  # the interpreter is shutting down and starts no more threads
        work(*args)
        return None
    return thread
