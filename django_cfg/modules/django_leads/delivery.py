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
from typing import Any, Callable, Optional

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


def hand_over(lead: Lead, to: str = "", *, check: Any = None, way: str = "crm") -> Optional[LeadDelivery]:
    """Keep the lead and send it after the commit. Call it in the transaction that saves the project's own row.

    That holds only when both are in one database. A project whose leads live in another one keeps the body on its own row and
    uses ``client.send``: a crash between two commits would lose the lead without a trace.

    The same key again changes nothing: the first body stays, because the receiver would refuse another one.

    ``to`` names one of ``lead_receivers``; a name that is not there raises. The same key may go to two of them.

    ``check`` is the run of a form check (``form_check.mark(request)`` or its id on the row). The receiver is then only asked whether it would
    store the lead, by the same worker, and its answer settles ``way``. Nothing is kept or sent, and None comes back.
    """
    body = client.prepare(lead, visit=client.named(to).visit)
    if check is not None:
        from .asking import ask_after_commit

        ask_after_commit(getattr(check, "id", check), body, to, way)
        return None
    row, new = _rows().get_or_create(kind=Kind.LEAD, key=lead.key, receiver=to, defaults={"body": body})
    if new:
        _queue_after_commit(row)
    elif row.state == State.WAITING and _words(bytes(row.body)) != _words(body):
        logger.warning("lead %s was handed over again with other words; the first ones stay", lead.key)
    return row


def _words(body: bytes) -> dict:
    """The lead without its visit: a second try of the same form has seen other pages and is still the same lead."""
    row = json.loads(body)
    row.pop("visit", None)
    return row


def erase(key: str, to: str = "") -> LeadDelivery:
    """Ask the receiver that got the lead to erase the person behind this key, and forget their words here at once."""
    client.named(to)
    rows = _rows()
    with transaction.atomic(using=rows.db):
        rows.filter(kind=Kind.LEAD, key=key, receiver=to).exclude(state=State.SENT).update(state=State.DROPPED, body=b"", settled_at=timezone.now())
        # Asked also when the lead seems unsent: a call without an answer may have arrived. The receiver then takes no lead with this key.
        row, new = rows.get_or_create(kind=Kind.ERASURE, key=key, receiver=to, defaults={"body": json.dumps({"key": key}).encode()})
        if new:
            _queue_after_commit(row)
    return row


def _queue_after_commit(row: LeadDelivery) -> None:
    transaction.on_commit(partial(queue, row.pk), using=row._state.db, robust=True)


def queue(row_id: int) -> bool:
    """False when the queue is down: the sweep finds the row within a minute."""
    try:
        import django_rq

        name = _rows().values_list("receiver", flat=True).get(pk=row_id)
        django_rq.get_queue(client.named(name).queue).enqueue("django_cfg.modules.django_leads.tasks.deliver", row_id, job_timeout=120)
        return True
    except Exception as exc:  # noqa: BLE001 - the lead is kept; the form of the visitor must not fail for a queue
        logger.warning("could not queue lead delivery %s (%s); the sweep sends it", row_id, type(exc).__name__)
        return False


def deliver(row_id: int) -> str:
    """One attempt. Returns the state afterwards, or ``skipped`` when it is not this row's turn."""
    now = timezone.now()
    rows, known = _rows(), {name: receiver for name, receiver in client.receivers().items() if not receiver.sent_elsewhere}
    # A row of a receiver that left the configuration waits; it never goes to another one. Nor is it touched where the key is elsewhere.
    mine = rows.filter(pk=row_id, receiver__in=known, state=State.WAITING, next_at__lte=now).filter(Q(locked_at=None) | Q(locked_at__lt=now - LEASE))
    if not mine.update(locked_at=now, attempts=F("attempts") + 1):
        return "skipped"
    row = rows.filter(pk=row_id, state=State.WAITING, locked_at=now).first()
    if row is None:
        return "skipped"
    path = client.LEAD_PATH if row.kind == Kind.LEAD else client.ERASE_PATH
    result = client.call(path, bytes(row.body), receiver=known[row.receiver])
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
            transaction.on_commit(partial(lead_delivered.send_robust, sender=LeadDelivery, key=row.key, receiver=row.receiver, using=alias), using=alias)
        elif row.kind == Kind.LEAD and result.outcome is Outcome.REFUSED:
            transaction.on_commit(partial(lead_parked.send_robust, sender=LeadDelivery, key=row.key, receiver=row.receiver, status=result.status,
                                          reason=result.reason, using=alias), using=alias)
    if result.outcome is Outcome.REFUSED:
        logger.error("A %s is parked, %s refuses it (%s): %s. Look at it in the admin, Lead deliveries.", row.kind, _called(row.receiver), answer, row.key)
    elif result.outcome is Outcome.BLOCKED:
        logger.error("%s takes no leads from us (%s): check the key, the clock and the address. The leads are kept.", _called(row.receiver).capitalize(), answer)
    return changes.get("state", State.WAITING)


def _called(name: str) -> str:
    return f"the receiver {name}" if name else "the receiver"


@dataclass(frozen=True)
class Standing:
    """How many leads stand where at one receiver, for a person. Holds no key and no word of anybody."""

    waiting: int
    late: int  # of the waiting ones: longer than `LeadReceiver.alarm_after_minutes`
    parked: int
    oldest_minutes: int  # of the waiting ones
    answer: str  # what the receiver last said to a waiting one
    receiver: str = ""
    gone: bool = False  # the receiver is not in the configuration any more: all that waits is late

    @property
    def fine(self) -> bool:
        return not self.late and not self.parked

    def __str__(self) -> str:
        parts = []
        if self.waiting:
            hours, minutes = divmod(self.oldest_minutes, 60)
            age = f"{hours} h {minutes} min" if hours else f"{minutes} min"
            parts.append(f"Leads waiting for {_called(self.receiver)}: {self.waiting}, the oldest for {age}{f' (last answer: {self.answer})' if self.answer else ''}.")
            if self.gone:
                parts.append("It is not in the configuration: put it back, or nobody gets them.")
        if self.parked:
            parts.append(f"Leads refused by {_called(self.receiver)}, a person has to look: {self.parked}.")
        return " ".join(parts) or (f"No lead is waiting for {_called(self.receiver)}." if self.receiver else "No lead is waiting.")


def standings() -> list[Standing]:
    """One look at the table for each receiver, those included that left the configuration while leads wait for them. No receiver is asked."""
    known, open_rows = client.receivers(), _rows().filter(state__in=[State.WAITING, State.PARKED])
    gone = open_rows.exclude(receiver__in=known).order_by("receiver").values_list("receiver", flat=True).distinct()
    return [_standing(name, receiver.alarm_after_minutes) for name, receiver in known.items()] + [_standing(name, None) for name in gone]


def _standing(name: str, alarm_after_minutes: Optional[int]) -> Standing:
    now, rows = timezone.now(), _rows().filter(receiver=name)
    late_before = now - timedelta(minutes=alarm_after_minutes or 0)
    waiting = Q(state=State.WAITING)
    found = rows.filter(state__in=[State.WAITING, State.PARKED]).aggregate(
        waiting=Count("pk", filter=waiting), late=Count("pk", filter=waiting & Q(created_at__lt=late_before)),
        parked=Count("pk", filter=Q(state=State.PARKED)), oldest=Min("created_at", filter=waiting))
    oldest = found.pop("oldest")
    answer = rows.filter(waiting).exclude(answer="").order_by("-next_at").values_list("answer", flat=True).first() if oldest else None
    return Standing(**found, oldest_minutes=max(0, int((now - oldest).total_seconds() // 60)) if oldest else 0, answer=answer or "",
                    receiver=name, gone=alarm_after_minutes is None)


def sweep(limit: int = 200, send: Optional[Callable[[int], object]] = None) -> dict:
    """Queue what is due (or send it here with ``send``), alarm about what waits too long, remove old settled rows.

    Each receiver has its own ``limit`` and its own alarm: a long queue for one does not keep the leads of another.
    """
    now, done = timezone.now(), {"due": 0, "handed": 0, "late": 0, "removed": 0}
    for name, receiver in client.receivers().items():
        rows = _rows().filter(receiver=name)
        due = rows.filter(state=State.WAITING, next_at__lte=now).filter(Q(locked_at=None) | Q(locked_at__lt=now - LEASE))
        ids = list(due.order_by("next_at").values_list("pk", flat=True)[:limit])
        done["due"] += len(ids)
        done["handed"] += _hand(ids, send or queue)
        done["removed"] += rows.filter(state__in=[State.SENT, State.DROPPED], settled_at__lt=now - timedelta(days=receiver.keep_days)).delete()[0]
    for one in standings():
        done["late"] += one.late
        if one.late and _first_this_half_hour(one.receiver):
            logger.error("%s They are kept%s.", one, "" if one.gone else " and sent when the receiver answers")
    return done


def _hand(ids: list[int], send: Callable[[int], object]) -> int:
    """Three in a row that stay waiting: this receiver is down, and the others should not wait for its timeouts. The rest is due again next time."""
    handed = misses = 0
    for pk in ids:
        result = send(pk)
        handed += bool(result)
        misses = misses + 1 if result == State.WAITING else 0
        if misses == 3:
            break
    return handed


def _first_this_half_hour(receiver: str = "") -> bool:
    try:
        return bool(cache.add(f"django_leads:late-told:{receiver}", 1, timeout=1800))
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
