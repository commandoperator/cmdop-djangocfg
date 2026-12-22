"""Schedules that stopped succeeding: "no success within its period plus a margin".

Judged by the last success alone. A worker killed for memory, a time limit and an exception all look the same here, and so
does a run that never started: none of them leaves a success. RQ calls :func:`record_success` in the worker after a
scheduled job returned; nothing else writes that time.

The leading ``rqcron`` checks once a minute (:class:`ScheduleWatch`), not a worker: a check that runs on the queue it
watches is silent when that queue is dead.

Redis, on the schedules' connection:

``dcfg:rq_schedule:success``  hash, schedule name -> unix time of the last success
``dcfg:rq_schedule:since``    hash, schedule name -> when it was first seen; a new schedule is quiet for its first period
``dcfg:rq_schedule:overdue``  hash, schedule name -> {"since", "told"}; reported once when it starts, once when it ends
"""

from __future__ import annotations

import json
import logging
import re
import threading
import time
from collections.abc import Iterable
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from typing import TYPE_CHECKING

from croniter import croniter
from rq.utils import as_text

if TYPE_CHECKING:
    from redis import Redis

    from django_cfg.models.django.django_rq import RQScheduleConfig

logger = logging.getLogger("django_cfg.rq.schedules")

SUCCESS_KEY = "dcfg:rq_schedule:success"
SINCE_KEY = "dcfg:rq_schedule:since"
OVERDUE_KEY = "dcfg:rq_schedule:overdue"
CHECK_EVERY_S = 60
MIN_MARGIN_S = 900
MAX_AUTO_MARGIN_S = 3600
SUCCESS_CALLBACK = f"{__name__}.record_success"


def record_success(job, connection, result, *args, **kwargs) -> None:
    """RQ success callback of every scheduled job. Never raises: RQ would mark the job failed."""
    try:
        name = job.meta.get("schedule")
        if name:
            connection.hset(SUCCESS_KEY, name, time.time())
    except Exception as exc:  # noqa: BLE001
        logger.warning("Could not record the success of a scheduled job (%s)", type(exc).__name__)


def default_margin(period: float, timeout: float) -> int:
    """The run's own time limit, plus a tenth of the period between 15 minutes and an hour."""
    return int(timeout + min(MAX_AUTO_MARGIN_S, max(MIN_MARGIN_S, period / 10)))


def _after(schedule: RQScheduleConfig, moment: float) -> float:
    """When the next run after ``moment`` is due."""
    if schedule.interval:
        return moment + schedule.interval
    return croniter(schedule.cron, datetime.fromtimestamp(moment, tz=timezone.utc)).get_next(float)


def _timeout(schedule: RQScheduleConfig) -> float:
    from django.conf import settings

    if schedule.timeout:
        return schedule.timeout
    return (getattr(settings, "RQ_QUEUES", {}).get(schedule.queue) or {}).get("DEFAULT_TIMEOUT") or 180


def margin_of(schedule: RQScheduleConfig, moment: float | None = None) -> int:
    if schedule.success_margin is not None:
        return schedule.success_margin
    due = _after(schedule, time.time() if moment is None else moment)
    return default_margin(_after(schedule, due) - due, _timeout(schedule))


@dataclass(frozen=True)
class ScheduleState:
    name: str
    func: str
    due: str  # "every 3600s" or "cron 0 3 * * * (UTC)"
    last_success: float | None
    deadline: float
    overdue: bool

    def as_dict(self) -> dict:
        return asdict(self)


def _watched(schedules: Iterable[RQScheduleConfig]) -> dict[str, RQScheduleConfig]:
    from django_cfg.modules.django_rq.cron import schedule_name

    return {schedule_name(s): s for s in schedules if (s.cron or s.interval) and s.success_check}


def _finished(connection: Redis, name: str, schedule: RQScheduleConfig) -> bool:
    """A ``repeat`` schedule that had all its runs."""
    return schedule.repeat is not None and connection.zcard(f"rq:cron_job:{name}:jobs") >= schedule.repeat


def _times(connection: Redis, key: str) -> dict[str, float]:
    return {as_text(k): float(v) for k, v in connection.hgetall(key).items()}


def read_states(connection: Redis, schedules: Iterable[RQScheduleConfig], now: float | None = None) -> list[ScheduleState]:
    """Every watched schedule against its deadline. Reads only."""
    now = time.time() if now is None else now
    success, since = _times(connection, SUCCESS_KEY), _times(connection, SINCE_KEY)
    states = []
    for name, schedule in _watched(schedules).items():
        last = success.get(name)
        base = last if last is not None else since.get(name, now)
        deadline = _after(schedule, base) + margin_of(schedule, base)
        states.append(ScheduleState(
            name=name, func=schedule.func, last_success=last, deadline=deadline,
            due=f"cron {schedule.cron} (UTC)" if schedule.cron else f"every {schedule.interval}s",
            overdue=now > deadline and not _finished(connection, name, schedule),
        ))
    return states


def last_run(connection: Redis, name: str) -> str:
    """How the newest run ended, in words that hold no job data."""
    from rq.job import Job

    newest = connection.zrange(f"rq:cron_job:{name}:jobs", 0, 0, desc=True, withscores=True)
    if not newest:
        return "never started"
    job_id, started = as_text(newest[0][0]), _utc(newest[0][1])
    try:
        job = Job.fetch(job_id, connection=connection)
        status = job.get_status(refresh=False)
        found = job.latest_result()
        text = (found.exc_string or "") if found is not None else ""
    except Exception:  # noqa: BLE001 - expired, or written by another version
        return f"queued {started}, result no longer stored"
    if "Work-horse terminated" in text:
        signal = re.search(r"signal (\d+)", text)
        killed = f" by signal {signal.group(1)}" if signal else ""
        return f"queued {started}, worker process killed{killed} (signal 9 is usually out of memory)"
    if "JobTimeoutException" in text:
        return f"queued {started}, stopped at its time limit"
    # The class name only: an exception's message may quote a customer's data.
    error = text.strip().rsplit("\n", 1)[-1].split(":", 1)[0].strip()[:120]
    return f"queued {started}, {getattr(status, 'value', status)}" + (f" with {error}" if error else "")


def _utc(moment: float | None) -> str:
    return "never" if moment is None else f"{datetime.fromtimestamp(moment, tz=timezone.utc):%Y-%m-%d %H:%M} UTC"


# ── telling people ──


def alert_routes() -> list[str]:
    """Where an alert can go, in order: ``email`` (admin addresses and a sending backend), then ``telegram``."""
    from django_cfg.core.backends.mailers import default_backend_path
    from django_cfg.modules.django_email import get_admin_emails
    from django_cfg.modules.django_telegram import DjangoTelegram

    routes = []
    if get_admin_emails() and not any(word in default_backend_path().lower() for word in ("console", "dummy", "filebased")):
        routes.append("email")
    try:
        if DjangoTelegram().is_configured:
            routes.append("telegram")
    except Exception:  # noqa: BLE001 - not configured
        pass
    return routes


def tell(subject: str, message: str) -> bool:
    """Email first; Telegram when email is missing or refused. True when somebody was told."""
    from html import escape

    for route in alert_routes():
        try:
            if route == "email":
                from django_cfg.modules.django_email import get_admin_emails
                from django_cfg.modules.django_email.service import DjangoEmailService

                DjangoEmailService().send_now(subject, message, get_admin_emails())
                return True
            else:
                from django_cfg.modules.django_telegram import DjangoTelegram

                DjangoTelegram().send_now(f"<b>{escape(subject)}</b>\n\n{escape(message)}", parse_mode="HTML")
                return True
        except Exception as exc:  # noqa: BLE001 - try the next route
            logger.warning("Schedule alert by %s failed (%s)", route, type(exc).__name__)
    return False


def check_schedules(connection: Redis, schedules: Iterable[RQScheduleConfig], now: float | None = None) -> dict:
    """One check: remember new schedules, forget removed ones, report what started and what ended."""
    now = time.time() if now is None else now
    schedules = list(schedules)
    names = _watched(schedules)
    for name in names:
        connection.hsetnx(SINCE_KEY, name, now)
    for key in (SUCCESS_KEY, SINCE_KEY, OVERDUE_KEY):
        gone = [k for k in map(as_text, connection.hkeys(key)) if k not in names]
        if gone:
            connection.hdel(key, *gone)

    known = {as_text(k): json.loads(v) for k, v in connection.hgetall(OVERDUE_KEY).items()}
    states = {s.name: s for s in read_states(connection, schedules, now)}
    late = [s for s in states.values() if s.overdue]
    for state in late:
        if state.name not in known:
            logger.error(
                "Schedule %s has had no success since %s (%s; last run: %s)",
                state.func, _utc(state.last_success), state.due, last_run(connection, state.name),
                extra={"schedule": state.name, "func": state.func},
            )
            known[state.name] = {"since": now, "told": False}
            connection.hset(OVERDUE_KEY, state.name, json.dumps(known[state.name]))
    untold = [s for s in late if not known[s.name]["told"]]
    # An alert nobody received is tried again on the next check; the log line is not repeated.
    if untold and (tell(_subject(untold, "failing"), _lines(connection, untold)) or not alert_routes()):
        for state in untold:
            connection.hset(OVERDUE_KEY, state.name, json.dumps({**known[state.name], "told": True}))

    recovered = [states[name] for name in known if name in states and not states[name].overdue]
    if recovered:
        connection.hdel(OVERDUE_KEY, *(s.name for s in recovered))
        for state in recovered:
            logger.warning("Schedule %s succeeds again (%s)", state.func, _utc(state.last_success))
        told = [s for s in recovered if known[s.name]["told"]]
        if told:
            tell(_subject(told, "working again"), "\n".join(f"{s.func}: last success {_utc(s.last_success)}" for s in told))
    return {"watched": len(states), "overdue": [s.name for s in late], "recovered": [s.name for s in recovered]}


def _subject(states: list[ScheduleState], what: str) -> str:
    first = states[0].func.rsplit(".", 1)[-1]
    return f"Scheduled job {what}: {first}" + (f" and {len(states) - 1} more" if len(states) > 1 else "")


def _lines(connection: Redis, states: list[ScheduleState]) -> str:
    return "\n\n".join(
        f"{s.func} ({s.due})\nLast success: {_utc(s.last_success)}\nLast run: {last_run(connection, s.name)}" for s in states
    ) + "\n\nYou get one more message when it works again. Details: manage.py rq_cron_status"


class ScheduleWatch:
    """Runs :func:`check_schedules` and the check for letters never sent from the ``rqcron`` loop, once a minute, on its own
    thread: a slow mail server must not delay the schedules."""

    def __init__(self, schedules: Iterable[RQScheduleConfig], every: float = CHECK_EVERY_S):
        self._schedules, self._every = list(schedules), every
        self._next = 0.0
        self._thread: threading.Thread | None = None

    def tick(self, connection: Redis) -> bool:
        if time.monotonic() < self._next or (self._thread is not None and self._thread.is_alive()):
            return False
        self._next = time.monotonic() + self._every
        self._thread = threading.Thread(target=self._run, args=(connection,), daemon=True, name="rq-schedule-watch")
        self._thread.start()
        return True

    def _run(self, connection: Redis) -> None:
        from django.db import close_old_connections

        try:
            if self._schedules:
                check_schedules(connection, self._schedules)
        except Exception as exc:  # noqa: BLE001 - the next minute tries again
            logger.error("Schedule check failed (%s)", type(exc).__name__)
        try:
            from django_cfg.apps.system.mailer.services.stuck import report_stuck

            report_stuck()
        except Exception as exc:  # noqa: BLE001
            logger.error("Check for letters never sent failed (%s)", type(exc).__name__)
        finally:
            close_old_connections()


__all__ = ["ScheduleState", "ScheduleWatch", "alert_routes", "check_schedules", "margin_of", "read_states", "record_success"]
