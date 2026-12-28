"""The receiver's part of a form check (`django_form_check`): would it store this lead? Asked by the worker that sends the real ones.

A check's lead is never kept and never sent: the receiver goes through everything it does for a lead and takes it back.
"""

from __future__ import annotations

import logging
from datetime import timedelta
from functools import partial
from typing import Any

from django.db import router, transaction

from . import client
from .models import LeadDelivery

logger = logging.getLogger("django_cfg.modules.django_leads")

WOULD_STORE = "would_store"
PAUSES = (1, 2, 3, 4)  # minutes between the tries: ten in all, inside `FormCheck.wait_minutes`


def ask_after_commit(run_id: Any, body: bytes, to: str, way: str) -> None:
    client.named(to)  # a wrong name raises here, as for a real lead
    transaction.on_commit(partial(_queue, str(run_id), body, to, way), using=router.db_for_write(LeadDelivery), robust=True)


def _queue(run_id: str, body: bytes, to: str, way: str) -> None:
    from django_cfg.modules import django_form_check as form_check

    try:
        _enqueue(client.named(to).queue, None, run_id, body, to, way)
    except Exception as exc:  # noqa: BLE001 - a queue that is away is what the check is there to tell
        form_check.fail(run_id, way, f"the queue took no job: {type(exc).__name__}")


def _enqueue(queue: str, minutes: int | None, *args: Any) -> None:
    import django_rq

    jobs, func = django_rq.get_queue(queue), "django_cfg.modules.django_leads.tasks.ask"
    if minutes is None:
        jobs.enqueue(func, *args, job_timeout=120)
    else:
        jobs.enqueue_in(timedelta(minutes=minutes), func, *args, job_timeout=120)


def ask(run_id: str, body: bytes, to: str, way: str, tries: int = 0) -> str:
    """One question. An outage is asked again, as a real lead would be sent again."""
    result = client.check(body, receiver=client.named(to))
    if result.outcome is client.Outcome.LATER and tries < len(PAUSES):
        _enqueue(client.named(to).queue, PAUSES[tries], run_id, body, to, way, tries + 1)
        return "again"
    report(run_id, result, way)
    return result.outcome.value


def report(run: Any, result: client.Result, way: str = "crm") -> None:
    """What the receiver's answer says about this way of a form check. For a project that calls ``client.check`` itself; ``run`` None does nothing.

    Not for an answer that will be asked again: a way speaks once.
    """
    from django_cfg.modules import django_form_check as form_check

    said = f"{result.status or 'no answer'} {result.reason}".strip()
    if result and result.reason == WOULD_STORE:
        if result.visit == "dropped":
            form_check.fail(run, way, f"{said}, but without the visit: it broke the receiver's rules")
        else:
            form_check.prove(run, way, said)
    elif result.reason == "replay":  # 200 as well, and it proves only that the key is known
        form_check.fail(run, way, f"{said}: the receiver knows this key already; give each check a key of its own")
    elif result.status == 404:
        form_check.cannot(run, way, "404: the receiver has no check, or the address is wrong")
    else:
        form_check.fail(run, way, said)
