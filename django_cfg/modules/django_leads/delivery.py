"""Keeping the calls until the receiver has them.

A lead waits as long as it takes: an outage of the receiver is no reason to give one up. Only an answer that no repeat can change
parks it. The words of the person are emptied from the row as soon as the receiver has them.
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from datetime import timedelta
from functools import partial
from typing import Callable, Optional

from django.core.cache import cache
from django.db import router, transaction
from django.db.models import Count, F, Min, Q
from django.utils import timezone

from . import client
from .models import LeadDelivery
from .signals import lead_delivered, lead_parked
from .types import Lead

logger = logging.getLogger("django_cfg.modules.django_leads")

Kind, State = LeadDelivery.Kind, LeadDelivery.State
PAUSES = (1, 5, 15, 30, 60)  # minutes; the last one repeats
LEASE = timedelta(minutes=5)  # longer than the longest call (LeadReceiver.timeout is at most a minute)


def _rows(using: Optional[str] = None):
    return LeadDelivery.objects.using(using or router.db_for_write(LeadDelivery))


def hand_over(lead: Lead) -> LeadDelivery:
    """Keep the lead and send it after the commit. Call it in the transaction that saves the project's own row.

    That holds only when both are in one database. A project whose leads live in another one keeps the body on its own row and
    uses ``client.send``: a crash between two commits would lose the lead without a trace.

    The same key again changes nothing: the first body stays, because the receiver would refuse another one.
    """
    body = client.prepare(lead)
    row, new = _rows().get_or_create(kind=Kind.LEAD, key=lead.key, defaults={"body": body})
    if new:
        _queue_after_commit(row)
    elif row.state == State.WAITING and bytes(row.body) != body:
        logger.warning("lead %s was handed over again with other words; the first ones stay", lead.key)
    return row


def erase(key: str) -> LeadDelivery:
    """Ask the receiver to erase the person behind this key, and forget their words here at once."""
    rows = _rows()
    with transaction.atomic(using=rows.db):
        rows.filter(kind=Kind.LEAD, key=key).exclude(state=State.SENT).update(state=State.DROPPED, body=b"", settled_at=timezone.now())
        # Asked also when the lead seems unsent: a call without an answer may have arrived. The receiver then takes no lead with this key.
        row, new = rows.get_or_create(kind=Kind.ERASURE, key=key, defaults={"body": json.dumps({"key": key}).encode()})
        if new:
            _queue_after_commit(row)
    return row


def _queue_after_commit(row: LeadDelivery) -> None:
    transaction.on_commit(partial(queue, row.pk), using=row._state.db, robust=True)


def queue(row_id: int) -> bool:
    """False when the queue is down: the sweep finds the row within a minute."""
    try:
        import django_rq

        from .client import _receiver

        django_rq.get_queue(_receiver(None).queue).enqueue("django_cfg.modules.django_leads.tasks.deliver", row_id, job_timeout=120)
        return True
    except Exception as exc:  # noqa: BLE001 - the lead is kept; the form of the visitor must not fail for a queue
        logger.warning("could not queue lead delivery %s (%s); the sweep sends it", row_id, type(exc).__name__)
        return False


def deliver(row_id: int) -> str:
    """One attempt. Returns the state afterwards, or ``skipped`` when it is not this row's turn."""
    now = timezone.now()
    rows = _rows()
    mine = rows.filter(pk=row_id, state=State.WAITING, next_at__lte=now).filter(Q(locked_at=None) | Q(locked_at__lt=now - LEASE))
    if not mine.update(locked_at=now, attempts=F("attempts") + 1):
        return "skipped"
    row = rows.filter(pk=row_id, state=State.WAITING, locked_at=now).first()
    if row is None:
        return "skipped"
    path = client.LEAD_PATH if row.kind == Kind.LEAD else client.ERASE_PATH
    result = client.call(path, bytes(row.body))
    return _settle(row, result)


def _settle(row: LeadDelivery, result: client.Result) -> str:
    Outcome = client.Outcome
    now = timezone.now()
    answer = f"{result.status or 'no answer'} {result.reason}".strip()[:80]
    changes: dict = {"locked_at": None, "answer": answer}
    if result.outcome is Outcome.SENT:
        changes |= {"state": State.SENT, "body": b"", "settled_at": now}
    elif result.outcome is Outcome.REFUSED:
        changes |= {"state": State.PARKED, "settled_at": now}  # the body stays: a person has to see what was refused
    else:
        changes["next_at"] = now + timedelta(minutes=PAUSES[min(row.attempts, len(PAUSES)) - 1])
    alias = row._state.db
    with transaction.atomic(using=alias):
        # Only while the lease is ours: an erasure or a later attempt may have settled the row meanwhile.
        if not _rows(alias).filter(pk=row.pk, state=State.WAITING, locked_at=row.locked_at).update(**changes):
            return "skipped"
        if row.kind == Kind.LEAD and result.outcome is Outcome.SENT:
            transaction.on_commit(partial(lead_delivered.send_robust, sender=LeadDelivery, key=row.key, using=alias), using=alias)
        elif row.kind == Kind.LEAD and result.outcome is Outcome.REFUSED:
            transaction.on_commit(partial(lead_parked.send_robust, sender=LeadDelivery, key=row.key, status=result.status,
                                          reason=result.reason, using=alias), using=alias)
    if result.outcome is Outcome.REFUSED:
        logger.error("A %s is parked, the receiver refuses it (%s): %s. Look at it in the admin, Lead deliveries.", row.kind, answer, row.key)
    elif result.outcome is Outcome.BLOCKED:
        logger.error("The receiver takes no leads from us (%s): check the key, the clock and the address. The leads are kept.", answer)
    return changes.get("state", State.WAITING)


@dataclass(frozen=True)
class Standing:
    """How many leads stand where, for a person. Holds no key and no word of anybody."""

    waiting: int
    late: int  # of the waiting ones: longer than `LeadReceiver.alarm_after_minutes`
    parked: int
    oldest_minutes: int  # of the waiting ones
    answer: str  # what the receiver last said to a waiting one

    @property
    def fine(self) -> bool:
        return not self.late and not self.parked

    def __str__(self) -> str:
        parts = []
        if self.waiting:
            hours, minutes = divmod(self.oldest_minutes, 60)
            age = f"{hours} h {minutes} min" if hours else f"{minutes} min"
            parts.append(f"Leads waiting for the receiver: {self.waiting}, the oldest for {age}{f' (last answer: {self.answer})' if self.answer else ''}.")
        if self.parked:
            parts.append(f"Leads refused by the receiver, a person has to look: {self.parked}.")
        return " ".join(parts) or "No lead is waiting."


def standing() -> Standing:
    """One look at the table; the receiver is not asked."""
    from .client import _receiver

    now, rows = timezone.now(), _rows()
    late_before = now - timedelta(minutes=_receiver(None).alarm_after_minutes)
    waiting = Q(state=State.WAITING)
    found = rows.filter(state__in=[State.WAITING, State.PARKED]).aggregate(
        waiting=Count("pk", filter=waiting), late=Count("pk", filter=waiting & Q(created_at__lt=late_before)),
        parked=Count("pk", filter=Q(state=State.PARKED)), oldest=Min("created_at", filter=waiting))
    oldest = found.pop("oldest")
    answer = rows.filter(waiting).exclude(answer="").order_by("-next_at").values_list("answer", flat=True).first() if oldest else None
    return Standing(**found, oldest_minutes=max(0, int((now - oldest).total_seconds() // 60)) if oldest else 0, answer=answer or "")


def sweep(limit: int = 200, send: Optional[Callable[[int], object]] = None) -> dict:
    """Queue what is due (or send it here with ``send``), alarm about what waits too long, remove old settled rows."""
    from .client import _receiver

    receiver, now, rows = _receiver(None), timezone.now(), _rows()
    due = rows.filter(state=State.WAITING, next_at__lte=now).filter(Q(locked_at=None) | Q(locked_at__lt=now - LEASE))
    ids = list(due.order_by("next_at").values_list("pk", flat=True)[:limit])
    handed = sum(bool((send or queue)(pk)) for pk in ids)
    now_standing = standing()
    if now_standing.late and _first_this_half_hour():
        logger.error("%s They are kept and sent when the receiver answers.", now_standing)
    removed, _ = rows.filter(state__in=[State.SENT, State.DROPPED], settled_at__lt=now - timedelta(days=receiver.keep_days)).delete()
    return {"due": len(ids), "handed": handed, "late": now_standing.late, "removed": removed}


def _first_this_half_hour() -> bool:
    try:
        return bool(cache.add("django_leads:late-told", 1, timeout=1800))
    except Exception:  # noqa: BLE001 - without the cache a second alarm is better than none
        return True


def again(row: LeadDelivery) -> bool:
    """A person wants a parked lead sent again, or a waiting one now. False for a settled row and for one that is being sent."""
    alias, now = row._state.db, timezone.now()
    changed = _rows(alias).filter(pk=row.pk, state__in=[State.PARKED, State.WAITING]).filter(Q(locked_at=None) | Q(locked_at__lt=now - LEASE)).update(
        state=State.WAITING, attempts=0, next_at=now, settled_at=None)
    if changed:
        _queue_after_commit(row)
    return bool(changed)
