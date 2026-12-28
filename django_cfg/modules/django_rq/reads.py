"""Looking at queues without touching them.

RQ cleans up while it counts: `len(registry)` moves abandoned jobs to the failed registry, runs their failure callbacks and
drops expired rows, and `Worker.all` forgets workers. That belongs to the workers' own maintenance, not to a status page or
a health check, which may also run with a read-only Redis user.
"""

from __future__ import annotations

import time
from typing import Any

from rq import Queue, Worker


def registry_count(registry: Any) -> int:
    return registry.get_job_count(cleanup=False)


# The newest entries that are looked at. A registry with more of them is far over any threshold already.
_RECENT_FAILURES_MAX = 10_000


def recent_failures(queue: Queue, within_sec: float) -> int:
    """How many jobs of the queue failed for good within the last `within_sec` seconds.

    RQ keeps a failed job for a year unless its `failure_ttl` says otherwise, so the size of the registry tells what has
    piled up and not what is going on. The registry's score is the time of the failure plus that ttl.
    """
    from rq.defaults import DEFAULT_FAILURE_TTL
    from rq.job import Job
    from rq.utils import str_to_date

    connection, key = queue.connection, queue.failed_job_registry.key
    rows = connection.zrange(key, 0, _RECENT_FAILURES_MAX - 1, desc=True, withscores=True)
    forever = connection.zrangebyscore(key, "-inf", "(0", withscores=True)  # failure_ttl=-1 is stored as the score -1
    entries = dict(rows) | dict(forever)
    if not entries:
        return 0
    with connection.pipeline(transaction=False) as pipe:
        for job_id in entries:
            pipe.hmget(Job.key_for(job_id.decode() if isinstance(job_id, bytes) else job_id), "created_at", "failure_ttl", "ended_at")
        details = pipe.execute()

    since = time.time() - within_sec
    recent = 0
    for score, (created_at, ttl, ended_at) in zip(entries.values(), details):
        if created_at is None:
            continue  # the job itself is gone
        if score >= 0:
            failed_at = score - (int(ttl) if ttl else DEFAULT_FAILURE_TTL)
        else:
            failed_at = str_to_date(ended_at).timestamp() if ended_at else 0.0
        recent += failed_at >= since
    return recent


def live_workers(queue: Queue) -> list[Worker]:
    """`Worker.all(queue=queue)` for the workers that are there."""
    connection = queue.connection
    keys = [key for key in Worker.all_keys(queue=queue) if connection.exists(key)]
    return [worker for key in keys if (worker := Worker.find_by_key(key, connection=connection)) is not None]
