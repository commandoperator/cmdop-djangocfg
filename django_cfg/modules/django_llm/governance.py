"""LLM purposes: who a call is for, and whether that purpose may spend right now.

A *purpose* is a dotted lowercase name (``ingestion.sites``). The nearest scope wins:

1. the call's own ``purpose=`` keyword (every public entry point takes one),
2. the innermost ``with llm_purpose("..."):`` block (also a decorator, sync or async: rq jobs, commands, views),
3. ``"default"``.

``DjangoConfig.llm.paused_purposes`` switches purposes off. A rule pauses its own name and every name below it on a
dot (``ingestion`` pauses ``ingestion.sites``, not ``ingestionx``); ``"*"`` pauses everything. Each network path calls
``admit()`` (or ``check_paused()`` above a model chain) before any network I/O and before a provider key is read; a
paused purpose raises ``LLMPurposePaused`` and logs one WARNING per (purpose, rule) per process per UTC day.

``admit()`` returns an ``Admission``, the one object per call that a later spend counter settles
(``Admission.settle(cost_usd, source)``; a no-op today). Gates above a model chain (the router, task chains, a chat turn)
use ``check_paused()`` so one call is never admitted twice.

The purpose lives in a ``contextvars.ContextVar``: it follows ``await``, ``asyncio.create_task`` and
``asyncio.to_thread``. A plain ``threading.Thread`` or ``ThreadPoolExecutor`` starts empty; the engine's own threads run
under ``contextvars.copy_context()``. Do not hold a ``with llm_purpose(...)`` open across a ``yield`` of an async
generator: its steps may run in different contexts.
"""

from __future__ import annotations

import contextvars
import functools
import inspect
import logging
import re
import threading
from contextlib import contextmanager
from datetime import date, datetime, timezone
from typing import Any, Callable, Iterator, Optional, TypeVar

from .core.errors import LLMPurposePaused

logger = logging.getLogger("django_cfg.django_llm.governance")

#: A purpose name. Same grammar as ``django_cfg.models.django.llm.PURPOSE_PATTERN`` (a test keeps them equal).
PURPOSE_PATTERN = r"[a-z0-9_]+(\.[a-z0-9_]+)*"
DEFAULT_PURPOSE = "default"
WILDCARD = "*"

F = TypeVar("F", bound=Callable[..., Any])

_purpose: contextvars.ContextVar[Optional[str]] = contextvars.ContextVar("django_llm_purpose", default=None)
#: The tokens of the `with llm_purpose(...)` blocks open in THIS context, innermost last. Per context, not per instance:
#: one shared instance (`INGEST = llm_purpose("ingestion")`) may be entered by several tasks or threads at once.
_open_scopes: contextvars.ContextVar[tuple] = contextvars.ContextVar("django_llm_purpose_scopes", default=())


def validate_purpose(name: Any) -> str:
    """``name`` if it is a dotted lowercase purpose name, else ``ValueError``. ``"*"`` is a pause rule, not a purpose."""
    if not isinstance(name, str) or not re.fullmatch(PURPOSE_PATTERN, name):
        raise ValueError(
            f"invalid LLM purpose {name!r}: use a dotted lowercase name like 'ingestion.sites' ([a-z0-9_] between dots)"
        )
    return name


def scoped_purpose() -> Optional[str]:
    """The innermost ``llm_purpose`` in force, or ``None`` when no scope set one."""
    return _purpose.get()


def current_purpose(explicit: Optional[str] = None, *, default: str = DEFAULT_PURPOSE) -> str:
    """The purpose of a call: ``explicit`` (the ``purpose=`` keyword) > innermost scope > ``default``."""
    if explicit is not None:
        return validate_purpose(explicit)
    return _purpose.get() or default


@contextmanager
def purpose_scope(name: Optional[str]) -> Iterator[None]:
    """Set the purpose for the block; ``None`` leaves the current scope as it is (for ``purpose=None`` keywords)."""
    if name is None:
        yield
        return
    token = _purpose.set(validate_purpose(name))
    try:
        yield
    finally:
        _purpose.reset(token)


@contextmanager
def default_purpose(name: str) -> Iterator[None]:
    """Set ``name`` for the block only when no scope set a purpose (the framework's own defaults, e.g. ``"chat"``)."""
    with purpose_scope(None if _purpose.get() else name):
        yield


class llm_purpose:
    """Run LLM calls under a purpose: ``with llm_purpose("ingestion.sites"): ...`` or ``@llm_purpose("dedup")``.

    Nested scopes restore the outer purpose on exit; a call's own ``purpose=`` keyword still wins inside.
    As a decorator it works on sync and ``async def`` functions (each call opens its own scope).
    """

    def __init__(self, name: str) -> None:
        self.name = validate_purpose(name)

    def __enter__(self) -> "llm_purpose":
        token = _purpose.set(self.name)
        _open_scopes.set(_open_scopes.get() + (token,))
        return self

    def __exit__(self, *exc: Any) -> None:
        scopes = _open_scopes.get()
        _open_scopes.set(scopes[:-1])
        _purpose.reset(scopes[-1])

    def __call__(self, fn: F) -> F:
        name = self.name
        if inspect.iscoroutinefunction(fn):
            @functools.wraps(fn)
            async def async_inner(*args: Any, **kwargs: Any) -> Any:
                with purpose_scope(name):
                    return await fn(*args, **kwargs)

            return async_inner  # type: ignore[return-value]

        @functools.wraps(fn)
        def inner(*args: Any, **kwargs: Any) -> Any:
            with purpose_scope(name):
                return fn(*args, **kwargs)

        return inner  # type: ignore[return-value]

    def __repr__(self) -> str:
        return f"llm_purpose({self.name!r})"


# ── pause ──────────────────────────────────────────────────────────────────────


def _paused_rules() -> tuple[str, ...]:
    """``DjangoConfig.llm.paused_purposes`` of the published config; empty without one (fail open on a missing config)."""
    try:
        from ._integration import get_current_config

        llm = getattr(get_current_config(), "llm", None)
    except Exception:  # noqa: BLE001 - no config registry (bare library use): nothing is paused
        return ()
    rules = getattr(llm, "paused_purposes", None)
    return tuple(rules) if rules else ()


def matching_rule(purpose: str, rules: "tuple[str, ...] | list[str]") -> Optional[str]:
    """The first rule that pauses ``purpose`` (itself, a dotted ancestor, or ``"*"``), else ``None``."""
    for rule in rules:
        if rule == WILDCARD or purpose == rule or purpose.startswith(rule + "."):
            return rule
    return None


def _utc_today() -> date:
    return datetime.now(timezone.utc).date()


_warned_lock = threading.Lock()
_warned: set[tuple[str, str, date]] = set()


def _warn_once(purpose: str, rule: str) -> None:
    """One WARNING per (purpose, rule) per process per UTC day; a paused rq worker must not flood the log."""
    today = _utc_today()
    key = (purpose, rule, today)
    with _warned_lock:
        if key in _warned:
            return
        stale = {k for k in _warned if k[2] != today}
        _warned.difference_update(stale)
        _warned.add(key)
    logger.warning(
        "LLM purpose %r is paused by DjangoConfig.llm.paused_purposes rule %r: its calls are refused before any "
        "network I/O (LLMPurposePaused). Logged once per UTC day per process.",
        purpose, rule,
    )


def check_paused(purpose: Optional[str] = None, *, default: str = DEFAULT_PURPOSE) -> str:
    """Resolve the call's purpose and raise ``LLMPurposePaused`` when it is paused; returns the purpose.

    For gates above a model chain (they must not create a second ``Admission`` for the same call).
    """
    resolved = current_purpose(purpose, default=default)
    rules = _paused_rules()
    if rules:
        rule = matching_rule(resolved, rules)
        if rule is not None:
            _warn_once(resolved, rule)
            raise LLMPurposePaused(resolved, rule)
    return resolved


class Admission:
    """One admitted LLM call. ``settle`` records what it cost (a spend counter plugs in here; a no-op today)."""

    __slots__ = ("purpose", "cost_usd", "cost_source", "settled")

    def __init__(self, purpose: str) -> None:
        self.purpose = purpose
        self.cost_usd: Optional[float] = None
        self.cost_source: Optional[str] = None
        self.settled = False

    def settle(self, cost_usd: Optional[float] = None, source: Optional[str] = None) -> None:
        """Record the call's cost (``source``: "provider" for ``usage.cost``, "estimate" for the catalogue). No-op today."""
        self.cost_usd = cost_usd
        self.cost_source = source
        self.settled = True

    def __repr__(self) -> str:
        return f"Admission(purpose={self.purpose!r})"


def admit(purpose: Optional[str] = None, *, default: str = DEFAULT_PURPOSE) -> Admission:
    """Admit one LLM call before its network I/O: raises ``LLMPurposePaused`` when the purpose is paused.

    ``purpose`` is the call's ``purpose=`` keyword (``None``: innermost scope, else ``default``).
    """
    return Admission(check_paused(purpose, default=default))


def _reset_for_tests() -> None:
    """Forget the once-per-day log marks (tests)."""
    with _warned_lock:
        _warned.clear()


__all__ = [
    "Admission",
    "DEFAULT_PURPOSE",
    "PURPOSE_PATTERN",
    "admit",
    "check_paused",
    "current_purpose",
    "default_purpose",
    "llm_purpose",
    "matching_rule",
    "purpose_scope",
    "scoped_purpose",
    "validate_purpose",
]
