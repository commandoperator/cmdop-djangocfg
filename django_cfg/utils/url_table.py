"""The first look-up of a URL name is done by one thread; the others wait for it.

Django builds its table of names on the first ``reverse()``, for each language (and one more for each namespace), and lets every
thread that comes meanwhile build it as well. A process that starts under load then does the same work dozens of times over, and the
threads fight for the interpreter: 60 first requests stood for 11 seconds where one alone took 0.15 (2026-12-27).
"""

from __future__ import annotations

import threading
from collections.abc import Callable

from django.urls import get_resolver, get_urlconf, reverse
from django.utils.translation import get_language

#: Longer than any table takes. After it the thread goes on and builds its own, as Django does.
WAIT_S = 30

_lock = threading.RLock()  # importing the URLconf may itself ask for a URL
_done: set[tuple[object, str | None, str]] = set()  # (URLconf, language, name)


def _first_alone[T](name: str, work: Callable[[], T]) -> T:
    # Nothing is asked of Django before the lock, not even `get_resolver`: threads that call it together for the first time make a
    # resolver each, and the last one takes the place of the one whose table is built.
    key = (get_urlconf(), get_language(), name)
    if key in _done:
        return work()
    held = _lock.acquire(timeout=WAIT_S)
    try:
        return work()
    finally:
        if len(_done) < 1000:  # a project that makes URLconfs as it goes
            _done.add(key)
        if held:
            _lock.release()


def reverse_first_alone(name: str) -> str:
    """``reverse(name)`` for a name that many first requests ask for together."""
    build_url_table_once()
    return _first_alone(name, lambda: reverse(name))


def build_url_table_once() -> None:
    """The table without a namespace, before anybody needs it. Never raises: Django itself reports a broken URLconf where it is used."""
    try:
        _first_alone("", lambda: get_resolver(get_urlconf()).reverse_dict)
    except Exception:  # noqa: BLE001
        return
