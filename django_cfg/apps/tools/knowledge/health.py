"""Private operator snapshot of recorded index work, without provider or Redis calls."""

from django.db.models import Count, Min, Q
from django.utils import timezone

from .admission import allocation_query, embedding_alias
from .models import EmbeddingAttempt, Revision
from .settings import knowledge_config

_FIELDS = (
    "pending_count", "running_count", "ready_count", "failed_count",
    "oldest_pending_age_seconds", "stale_running_count",
    "allocation_admitted", "remaining_micro_usd", "unknown_attempt_count",
)


def collect_index_health():
    """No content, identity, provider responses or credential values in output."""
    from datetime import timedelta
    from .tasks import JOB_TIMEOUT
    from django_cfg.modules.django_llm.embeddings.admitted import reservation_micro_usd

    empty = dict.fromkeys(_FIELDS)
    try:
        cfg = knowledge_config()
        if not cfg.enabled:
            return {"status": "disabled", **empty}
        alias = embedding_alias()
        state = Revision.IndexState
        now = timezone.now()
        metrics = Revision.objects.using(alias).filter(
            state=Revision.State.APPROVED, document__is_public=True,
        ).aggregate(
            pending_count=Count("pk", filter=Q(index_state=state.PENDING)),
            running_count=Count("pk", filter=Q(index_state=state.RUNNING)),
            ready_count=Count("pk", filter=Q(index_state=state.READY)),
            failed_count=Count("pk", filter=Q(index_state=state.FAILED)),
            oldest_pending=Min("reviewed_at", filter=Q(index_state=state.PENDING)),
            stale_running_count=Count("pk", filter=Q(index_state=state.RUNNING,
                index_started_at__lt=now-timedelta(seconds=JOB_TIMEOUT+60))),
        )
        oldest = metrics.pop("oldest_pending")
        metrics["oldest_pending_age_seconds"] = max(0, int((now-oldest).total_seconds())) if oldest else None
        metrics.update(allocation_admitted=False, remaining_micro_usd=None, unknown_attempt_count=None)
        status = "local_only"
        if cfg.embedding is not None:
            allocation = allocation_query(alias, cfg.embedding).first()
            if allocation is not None:
                remaining = allocation.ceiling_micro_usd - allocation.debited_micro_usd
                metrics.update(allocation_admitted=remaining >= reservation_micro_usd(1),
                               remaining_micro_usd=remaining,
                               unknown_attempt_count=EmbeddingAttempt.objects.using(alias).filter(
                                   allocation_id=allocation.pk,
                                   state__in=(EmbeddingAttempt.State.UNKNOWN, EmbeddingAttempt.State.DISPATCHED),
                               ).count())
            status = "healthy" if metrics["allocation_admitted"] else "degraded"
        if metrics["failed_count"] or metrics["stale_running_count"] or metrics["unknown_attempt_count"]:
            status = "degraded"
        return {"status": status, **metrics}
    except Exception:
        return {"status": "unknown", **empty}
