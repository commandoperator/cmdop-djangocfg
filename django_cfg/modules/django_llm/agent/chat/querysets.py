"""Reads of the chat tables, once. A view, a service or a tool calls these and never spells a second copy of a filter.

`for_owner` is the only tenancy filter on threads: a thread outside it reads as missing. Time is passed in, never read here.
The thread must reach its messages as `messages` (the host's FK `related_name`).
"""

from __future__ import annotations

from datetime import datetime

from django.db import models

from django_cfg.modules.django_llm.agent.chat.actor import as_actor, legacy_pk, supports_visitors
from django_cfg.modules.django_llm.agent.chat.turn import Role, Status


def _has_field(model, name: str) -> bool:
    try:
        model._meta.get_field(name)
        return True
    except Exception:  # noqa: BLE001 - FieldDoesNotExist
        return False


class ThreadQuerySet(models.QuerySet):
    def for_actor(self, actor) -> "ThreadQuerySet":
        """THE tenancy filter: the actor's own threads (a user's by owner, a visitor's by token HMAC). Anyone else's, a missing one,
        and every thread for an actor that is nobody (an anonymous user without a token) are the same nothing."""
        who, actor = actor, as_actor(actor)
        if actor is None:  # a host-defined actor: its pk, as before; no pk owns nothing
            pk = legacy_pk(who)
            return self.filter(owner_id=pk) if pk is not None else self.none()
        if actor.is_user:
            return self.filter(owner_id=actor.user.pk)
        if actor.is_visitor and supports_visitors(self.model):
            return self.filter(owner__isnull=True, visitor=actor.visitor)
        return self.none()

    def for_owner(self, user) -> "ThreadQuerySet":
        """`for_actor` under its old name: a user (or an actor)."""
        return self.for_actor(user)

    def with_activity(self) -> "ThreadQuerySet":
        """Adds `message_count` and `last_message_at` for the sessions list (one query)."""
        return self.annotate(message_count=models.Count("messages"), last_message_at=models.Max("messages__created_at"))

    def nonempty(self) -> "ThreadQuerySet":
        """Threads that hold at least one message, with `message_count` and `last_message_at` read from the thread row itself
        (`last_seq` counts every message, none is deleted singly; `updated_at` moves with each write): no join, no group by."""
        return (
            self.filter(last_seq__gt=0)
            .annotate(message_count=models.F("last_seq"), last_message_at=models.F("updated_at"))
        )

    def of_kind(self, kind: str) -> "ThreadQuerySet":
        return self.filter(kind=kind)

    def newest_first(self) -> "ThreadQuerySet":
        return self.order_by("-updated_at", "-created_at")


class MessageQuerySet(models.QuerySet):
    def in_thread(self, thread) -> "MessageQuerySet":
        return self.filter(thread=thread)

    def running(self) -> "MessageQuerySet":
        return self.filter(role=Role.ASSISTANT, status=Status.RUNNING)

    def finished(self) -> "MessageQuerySet":
        return self.exclude(status=Status.RUNNING)

    def sent_by(self, actor, since: datetime) -> "MessageQuerySet":
        """The actor's own messages since `since`, over all their threads (starting a new session never resets a cap).
        A user by owner, a visitor by token HMAC; an actor that is nobody sent nothing (never `owner IS NULL`)."""
        who, actor = actor, as_actor(actor)
        if actor is None:
            pk = legacy_pk(who)
            if pk is None:
                return self.none()
            mine = models.Q(thread__owner_id=pk)
        elif actor.is_user:
            mine = models.Q(thread__owner_id=actor.user.pk)
            if _has_field(self.model._meta.get_field("thread").related_model, "claimed_at"):
                # a claimed visitor thread: what the visitor sent before the claim is not the user's (limits are not inherited)
                mine &= models.Q(thread__claimed_at__isnull=True) | models.Q(created_at__gte=models.F("thread__claimed_at"))
        elif actor.is_visitor and supports_visitors(self.model._meta.get_field("thread").related_model):
            mine = models.Q(thread__owner__isnull=True, thread__visitor=actor.visitor)
        else:
            return self.none()
        return self.filter(mine, role=Role.USER, created_at__gte=since)

    def window(self, thread, n: int, *, before_seq: int | None = None) -> list:
        """The last `n` messages the model may see, oldest first; `before_seq` leaves out that message and everything after.

        User messages, and answers that said something or are done: one that is only a card has no text. A `running` placeholder
        never. The cut is made in the database, so empty rows cannot shrink the window.
        """
        qs = self.in_thread(thread).finished().filter(models.Q(role=Role.USER) | models.Q(status=Status.DONE) | ~models.Q(text=""))
        if before_seq is not None:
            qs = qs.filter(seq__lt=before_seq)
        return list(qs.order_by("-seq")[:n])[::-1]


class AttachmentQuerySet(models.QuerySet):
    """Reads of the attachment table. Tenancy is `for_owner`: someone else's file reads as missing."""

    def for_owner(self, user) -> "AttachmentQuerySet":
        actor = as_actor(user)
        pk = legacy_pk(user) if actor is None else (actor.user.pk if actor.is_user else None)
        return self.filter(owner_id=pk) if pk is not None else self.none()  # visitors have no files

    def staged(self) -> "AttachmentQuerySet":
        return self.filter(status="staged")

    def expired(self, cutoff: datetime) -> "AttachmentQuerySet":
        """Staged uploads older than `cutoff`: never sent, safe to delete."""
        return self.filter(status="staged", created_at__lt=cutoff)

    def lapsed(self, cutoff: datetime) -> "AttachmentQuerySet":
        """Sent files whose bytes are still stored and were uploaded before `cutoff`: due for deletion by `keep_days`."""
        return self.filter(status="attached", created_at__lt=cutoff).exclude(file="")

    def stored_since(self, user, since: datetime) -> "AttachmentQuerySet":
        return self.for_owner(user).filter(created_at__gte=since)
