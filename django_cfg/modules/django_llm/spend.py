"""The LLM spend ledger: one row per (purpose, UTC day), micro-USD, read by the daily budget.

Every admitted call that knows its cost settles here (``governance.Admission.settle``). Rows are per exact purpose;
budgets aggregate them on read (a budget on ``ingestion`` sums ``ingestion`` and every ``ingestion.*``; ``"*"`` sums
all), so a purpose that leaks into ``default`` stays visible in ``manage.py llm_purposes``.

**Own connection, one thread.** Ledger reads and writes run on a dedicated worker thread per process:

- a caller's ``transaction.atomic()`` that rolls back must not erase money already spent, nor hold the row lock until
  the caller commits;
- async callers (vision ``aanalyze``, video, the agent plane) must not hit ``SynchronousOnlyOperation``.

The worker closes stale connections before each operation (``close_old_connections``). ``record`` never raises: a
ledger that cannot be written logs one ERROR per process per UTC day and the call's result is returned as usual.
``spent_micro_usd`` raises ``LedgerUnavailable``; the governance turns that into a typed refusal only for purposes that
have a budget (a purpose without one never reads the ledger).
"""

from __future__ import annotations

import logging
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
from decimal import ROUND_CEILING, Decimal, InvalidOperation
from typing import Any, Callable, Optional, TypeVar

logger = logging.getLogger("django_cfg.django_llm.spend")

T = TypeVar("T")
MICRO = Decimal(1_000_000)
_TIMEOUT_S = 10.0

_executor_lock = threading.Lock()
_executor: Optional[ThreadPoolExecutor] = None
_error_days: set[date] = set()


class LedgerUnavailable(Exception):
    """The ledger could not be read (no table yet, database down, timeout)."""


def utc_today() -> date:
    return datetime.now(timezone.utc).date()


def to_micro(cost_usd: Any) -> Optional[int]:
    """USD (float, Decimal, str) -> whole micro-USD rounded up; ``None`` for a missing, negative or non-finite cost."""
    if cost_usd is None or isinstance(cost_usd, bool):
        return None
    try:
        value = Decimal(str(cost_usd))
    except (InvalidOperation, ValueError):
        return None
    if not value.is_finite() or value < 0:
        return None
    return int((value * MICRO).to_integral_value(rounding=ROUND_CEILING))


def _worker() -> ThreadPoolExecutor:
    global _executor
    with _executor_lock:
        if _executor is None:
            _executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="llm-spend-ledger")
        return _executor


def _on_worker(fn: Callable[[], T]) -> T:
    """Run ``fn`` on the ledger thread (its own DB connection, autocommit) and wait for it."""
    if threading.current_thread().name.startswith("llm-spend-ledger"):
        return _guarded(fn)  # already on the worker (a nested call): do not deadlock on the single thread
    return _worker().submit(_guarded, fn).result(timeout=_TIMEOUT_S)


def _guarded(fn: Callable[[], T]) -> T:
    from django.db import close_old_connections

    close_old_connections()
    try:
        return fn()
    finally:
        close_old_connections()  # the thread lives on: it must not keep one of a small pool's connections


def _model():
    from .models import LLMPurposeSpend

    return LLMPurposeSpend


def _increment(purpose: str, day: date, micro: int, estimated: int, unpriced: int) -> None:
    from django.db import IntegrityError, transaction
    from django.db.models import F

    Spend = _model()
    fields = dict(micro_usd=F("micro_usd") + micro, estimated_micro_usd=F("estimated_micro_usd") + estimated,
                  calls=F("calls") + 1, unpriced_calls=F("unpriced_calls") + unpriced)
    if Spend.objects.filter(purpose=purpose, day=day).update(**fields):
        return
    try:
        with transaction.atomic():
            Spend.objects.create(purpose=purpose, day=day, micro_usd=micro, estimated_micro_usd=estimated,
                                 calls=1, unpriced_calls=unpriced)
    except IntegrityError:  # another process created the row first
        Spend.objects.filter(purpose=purpose, day=day).update(**fields)


def _log_write_error(day: date, exc: BaseException) -> None:
    if day not in _error_days:
        _error_days.add(day)
        logger.error("LLM spend ledger write failed (%s: %s); spend is not counted until it works again. "
                     "Logged once per UTC day per process.", type(exc).__name__, exc)


def record(purpose: str, cost_usd: Any = None, source: Optional[str] = None, *, wait: bool = True) -> None:
    """Count one call for ``purpose`` today: its cost (``source`` "provider" or "estimate"), or an unpriced call.

    ``wait=False`` queues the write and returns at once (an event loop that must not block on the database).
    """
    micro = to_micro(cost_usd)
    unpriced = 1 if micro is None else 0
    micro = micro or 0
    estimated = micro if source != "provider" else 0
    day = utc_today()

    def write() -> None:
        _increment(purpose, day, micro, estimated, unpriced)

    try:
        if wait:
            _on_worker(write)
        else:
            future = _worker().submit(_guarded, write)
            future.add_done_callback(lambda f: f.exception() and _log_write_error(day, f.exception()))
    except Exception as exc:  # noqa: BLE001 - never fail the caller over the ledger
        _log_write_error(day, exc)


def _rule_filter(rule: str):
    from django.db.models import Q

    if rule == "*":
        return Q()
    return Q(purpose=rule) | Q(purpose__startswith=rule + ".")


def spent_micro_usd(rule: str, day: Optional[date] = None, *, unpriced_micro: int = 0) -> int:
    """Today's (or ``day``'s) micro-USD for a budget rule (exact purpose, dotted descendants; ``"*"`` = all).

    ``unpriced_micro`` is what one call of unknown cost counts (``LLMGovernanceConfig.unpriced_call_usd``).
    """
    from django.db.models import Sum

    day = day or utc_today()

    def read() -> int:
        agg = _model().objects.filter(_rule_filter(rule), day=day).aggregate(s=Sum("micro_usd"), u=Sum("unpriced_calls"))
        return (agg["s"] or 0) + (agg["u"] or 0) * max(0, unpriced_micro)

    try:
        return _on_worker(read)
    except Exception as exc:  # noqa: BLE001
        raise LedgerUnavailable(f"{type(exc).__name__}: {exc}") from exc


def rows(day: Optional[date] = None) -> list[dict]:
    """Today's rows (report): purpose, micro_usd, estimated_micro_usd, calls, unpriced_calls."""
    day = day or utc_today()

    def read() -> list[dict]:
        return list(_model().objects.filter(day=day).order_by("purpose").values(
            "purpose", "micro_usd", "estimated_micro_usd", "calls", "unpriced_calls"))

    return _on_worker(read)


def drain(timeout: float = _TIMEOUT_S) -> None:
    """Wait for queued writes (tests, and a command that reports right after spending)."""
    _worker().submit(lambda: None).result(timeout=timeout)


def _reset_for_tests() -> None:
    _error_days.clear()
