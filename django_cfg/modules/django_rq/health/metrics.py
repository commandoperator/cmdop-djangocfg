"""
Per-queue metric collection for the RQ queue-health monitor.

``collect_queue_metrics`` reads a single queue's live state from Redis/RQ and
returns a plain :class:`QueueMetrics` dataclass. It never raises — on failure
it returns a ``QueueMetrics`` with ``collection_error`` set so the caller can
still log/alert sensibly.
"""
from __future__ import annotations
import logging

import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import List, Optional


from .scheduler import collect_scheduler_lag

logger = logging.getLogger(__name__)


@dataclass
class QueueMetrics:
    """
    Live health metrics for a single RQ queue.

    All ``*_age_sec`` / ``*_lag_sec`` values are non-negative seconds. ``None``
    means the metric could not be determined (e.g. no jobs, no workers).
    """

    queue: str

    # Depth
    depth: int = 0

    # Oldest queued job age (seconds)
    oldest_job_age_sec: Optional[float] = None

    # Failed jobs that RQ still keeps, however old
    failed_count: int = 0
    # Of those, the ones that failed within the window of the thresholds; None when it could not be read
    failed_recent_count: Optional[int] = None

    # Worker liveness
    worker_count: int = 0
    worker_heartbeat_age_sec: Optional[float] = None
    # How old that worker's heartbeat may get before it is late, from the expiry RQ set on its key at that heartbeat:
    # about worker_ttl (420 s) for an idle worker blocked in dequeue, job_monitoring_interval for a busy one. None when
    # the key's TTL could not be read (the evaluator then falls back to the configured threshold).
    worker_heartbeat_limit_sec: Optional[float] = None

    # Scheduler lag (most-overdue scheduled job, seconds)
    scheduler_lag_sec: Optional[float] = None

    # Orphan-id ratio: sampled queued IDs whose rq:job:<id> hash is missing
    orphan_id_ratio: float = 0.0
    orphan_sampled: int = 0
    orphan_missing: int = 0
    orphan_missing_ids: List[str] = field(default_factory=list)

    # Set when collection failed; metrics above are then best-effort/defaults
    collection_error: Optional[str] = None

    def as_context(self) -> dict:
        """Return a compact dict suitable for Telegram context / log extra."""
        ctx: dict = {
            "queue": self.queue,
            "depth": self.depth,
            "failed_kept": self.failed_count,
            "workers": self.worker_count,
            "orphan_ratio": round(self.orphan_id_ratio, 3),
        }
        if self.failed_recent_count is not None:
            ctx["failed_recent"] = self.failed_recent_count
        if self.oldest_job_age_sec is not None:
            ctx["oldest_job_age_sec"] = round(self.oldest_job_age_sec, 1)
        if self.worker_heartbeat_age_sec is not None:
            ctx["worker_heartbeat_age_sec"] = round(self.worker_heartbeat_age_sec, 1)
        if self.worker_heartbeat_limit_sec is not None:
            ctx["worker_heartbeat_limit_sec"] = round(self.worker_heartbeat_limit_sec, 1)
        if self.scheduler_lag_sec is not None:
            ctx["scheduler_lag_sec"] = round(self.scheduler_lag_sec, 1)
        if self.collection_error:
            ctx["collection_error"] = self.collection_error
        return ctx


def _aware(dt: datetime) -> datetime:
    """Coerce a naive datetime to UTC-aware."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _age_seconds(dt: Optional[datetime]) -> Optional[float]:
    """Return age of ``dt`` in seconds (clamped >= 0), or None."""
    if dt is None:
        return None
    now = datetime.now(timezone.utc)
    delta = (now - _aware(dt)).total_seconds()
    return max(0.0, delta)


def _collect_orphan_ratio(redis_conn, queue_name: str, sample_size: int) -> tuple[float, int, int, List[str]]:
    """
    Sample up to ``sample_size`` queued job IDs and check ``rq:job:<id>`` existence.

    Returns ``(ratio, sampled, missing, missing_ids)``. An "orphan" is a queued
    ID whose job hash has TTL-expired or never existed.
    """
    queue_key = f"rq:queue:{queue_name}"
    try:
        raw_ids = redis_conn.lrange(queue_key, 0, max(0, sample_size - 1))
    except Exception as exc:  # pragma: no cover - defensive
        logger.warning(f"orphan sample failed for queue '{queue_name}': {exc}")
        return 0.0, 0, 0, []

    ids = [k.decode("utf-8") if isinstance(k, bytes) else k for k in raw_ids]
    if not ids:
        return 0.0, 0, 0, []

    missing_ids: List[str] = []
    for job_id in ids:
        try:
            exists = redis_conn.exists(f"rq:job:{job_id}")
        except Exception:  # pragma: no cover - defensive
            exists = True  # treat unknowable as present, do not over-report
        if not exists:
            missing_ids.append(job_id)

    sampled = len(ids)
    missing = len(missing_ids)
    ratio = missing / sampled if sampled else 0.0
    return ratio, sampled, missing, missing_ids


# RQ expires a worker key `worker_ttl + 60` (idle) or `job_monitoring_interval + 60` (busy) after each heartbeat, and
# beats again before that: an idle worker when its blocking dequeue times out (worker_ttl - 15), a busy one every
# job_monitoring_interval. A worker is late once its heartbeat is older than that expiry minus the 60 s margin.
_RQ_EXPIRY_MARGIN_SEC = 60.0


def _freshest_worker(redis_conn, workers) -> tuple[Optional[float], Optional[float]]:
    """(heartbeat age, allowed age) of the worker furthest from being late; (None, None) without heartbeats.

    The allowed age comes from the TTL RQ put on the worker's own key, so an idle worker (about 405 s between beats with
    the default worker_ttl 420) is not called stale at 90 s. ``None`` limit: the TTL could not be read for any worker.
    """
    now = datetime.now(timezone.utc)
    best: Optional[tuple[float, float, Optional[float]]] = None  # (slack, age, limit)
    newest_age: Optional[float] = None
    for worker in workers:
        if not worker.last_heartbeat:
            continue
        age = max(0.0, (now - _aware(worker.last_heartbeat)).total_seconds())
        newest_age = age if newest_age is None else min(newest_age, age)
        try:
            remaining = redis_conn.ttl(worker.key)
        except Exception:  # noqa: BLE001 - a health probe never raises
            remaining = None
        if not isinstance(remaining, (int, float)) or remaining < 0:
            continue  # -2: key gone, -1: no expiry; no schedule to judge by
        limit = age + float(remaining) - _RQ_EXPIRY_MARGIN_SEC
        slack = limit - age
        if best is None or slack > best[0]:
            best = (slack, age, limit)
    if best is None:
        return newest_age, None
    return best[1], best[2]


def collect_queue_metrics(queue_name: str, orphan_sample_size: int = 200, failed_window_sec: int = 86_400) -> QueueMetrics:
    """
    Collect live health metrics for a single queue.

    Args:
        queue_name: Name of the queue to inspect.
        orphan_sample_size: Number of queued IDs to sample for the orphan ratio.
        failed_window_sec: How far back a failed job counts as recent.

    Returns:
        A :class:`QueueMetrics`. Never raises — failures set ``collection_error``.
    """
    metrics = QueueMetrics(queue=queue_name)

    try:
        import django_rq
        from django_cfg.modules.django_rq.reads import live_workers, recent_failures, registry_count

        queue = django_rq.get_queue(queue_name)
        redis_conn = queue.connection

        # Depth
        metrics.depth = len(queue)

        # Oldest queued job age — use ``enqueued_at`` (time the job entered
        # *this* queue), not ``created_at`` (time the Job object was first
        # instantiated). For RQ-scheduled periodic jobs ``created_at`` is
        # frozen at scheduler-startup time, so the metric would falsely
        # report an age of "process uptime" on every fire. ``enqueued_at``
        # reflects the current iteration. Falls back to ``created_at`` only
        # for one-shot legacy jobs that pre-date ``enqueued_at`` being set.
        if metrics.depth > 0:
            try:
                jobs = queue.get_jobs(0, 1)
                if jobs:
                    job = jobs[0]
                    ref_ts = getattr(job, "enqueued_at", None) or job.created_at
                    metrics.oldest_job_age_sec = _age_seconds(ref_ts)
            except Exception as exc:
                logger.warning(f"oldest-job lookup failed for '{queue_name}': {exc}")

        # Failed registry
        try:
            metrics.failed_count = registry_count(queue.failed_job_registry)
            metrics.failed_recent_count = recent_failures(queue, failed_window_sec)
        except Exception as exc:
            logger.warning(f"failed-registry lookup failed for '{queue_name}': {exc}")

        # Worker liveness
        try:
            workers = live_workers(queue)
            metrics.worker_count = len(workers)
            age, limit = _freshest_worker(redis_conn, workers)
            metrics.worker_heartbeat_age_sec = age
            metrics.worker_heartbeat_limit_sec = limit
        except Exception as exc:
            logger.warning(f"worker lookup failed for '{queue_name}': {exc}")

        # Scheduler lag (global, but reported per-queue for context)
        try:
            metrics.scheduler_lag_sec = collect_scheduler_lag(redis_conn)
        except Exception as exc:
            logger.warning(f"scheduler-lag lookup failed for '{queue_name}': {exc}")

        # Orphan-id ratio
        ratio, sampled, missing, missing_ids = _collect_orphan_ratio(
            redis_conn, queue_name, orphan_sample_size
        )
        metrics.orphan_id_ratio = ratio
        metrics.orphan_sampled = sampled
        metrics.orphan_missing = missing
        metrics.orphan_missing_ids = missing_ids

    except Exception as exc:
        metrics.collection_error = str(exc)
        logger.error(
            f"failed to collect metrics for queue '{queue_name}': {exc}",
            exc_info=True,
            extra={"queue": queue_name, "metric": "collection", "status": "critical"},
        )

    return metrics


__all__ = [
    "QueueMetrics",
    "collect_queue_metrics",
]
