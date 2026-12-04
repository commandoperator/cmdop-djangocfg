"""Read-only, local Notion outbox metrics for trusted operators."""

from __future__ import annotations

from datetime import datetime
from typing import Literal, TypedDict

from django.db import router
from django.db.models import Count, Min, Q
from django.utils import timezone

from .models import NotionOutbox


class OutboxHealth(TypedDict):
    status: Literal["healthy", "degraded", "unknown"]
    pending_count: int | None
    failed_count: int | None
    sending_count: int | None
    dead_count: int | None
    backlog_count: int | None
    oldest_pending_age_seconds: int | None
    oldest_backlog_age_seconds: int | None


def _age_seconds(oldest: datetime | None, now: datetime) -> int | None:
    return None if oldest is None else max(0, int((now - oldest).total_seconds()))


def collect_outbox_health(*, using: str | None = None) -> OutboxHealth:
    """Measure recorded delivery work on the outbox's write database.

    A single aggregate query reads counts and timestamps only. Backlog includes
    pending, failed and sending rows; dead rows need operator attention.
    No payload, key, target, error text, Notion API or Redis access is needed.
    Unavailable metrics are null, never a misleading empty healthy queue.
    """
    Status = NotionOutbox.Status
    unresolved = (Status.PENDING, Status.FAILED, Status.SENDING)
    try:
        alias = using if using is not None else router.db_for_write(NotionOutbox)
        metrics = (
            NotionOutbox.objects.using(alias)
            .filter(status__in=(*unresolved, Status.DEAD))
            .aggregate(
                pending_count=Count("pk", filter=Q(status=Status.PENDING)),
                failed_count=Count("pk", filter=Q(status=Status.FAILED)),
                sending_count=Count("pk", filter=Q(status=Status.SENDING)),
                dead_count=Count("pk", filter=Q(status=Status.DEAD)),
                oldest_pending=Min("created_at", filter=Q(status=Status.PENDING)),
                oldest_backlog=Min("created_at", filter=Q(status__in=unresolved)),
            )
        )
        now = timezone.now()
        return {
            "status": "degraded" if metrics["dead_count"] else "healthy",
            "pending_count": metrics["pending_count"],
            "failed_count": metrics["failed_count"],
            "sending_count": metrics["sending_count"],
            "dead_count": metrics["dead_count"],
            "backlog_count": (
                metrics["pending_count"] + metrics["failed_count"] + metrics["sending_count"]
            ),
            "oldest_pending_age_seconds": _age_seconds(metrics["oldest_pending"], now),
            "oldest_backlog_age_seconds": _age_seconds(metrics["oldest_backlog"], now),
        }
    except Exception:
        # A connection/router failure can contain private configuration or
        # database diagnostics. Do not relay exception text in this surface.
        return {
            "status": "unknown",
            "pending_count": None,
            "failed_count": None,
            "sending_count": None,
            "dead_count": None,
            "backlog_count": None,
            "oldest_pending_age_seconds": None,
            "oldest_backlog_age_seconds": None,
        }
