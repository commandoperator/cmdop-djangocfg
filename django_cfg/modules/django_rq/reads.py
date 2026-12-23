"""Looking at queues without touching them.

RQ cleans up while it counts: `len(registry)` moves abandoned jobs to the failed registry, runs their failure callbacks and
drops expired rows, and `Worker.all` forgets workers. That belongs to the workers' own maintenance, not to a status page or
a health check, which may also run with a read-only Redis user.
"""

from __future__ import annotations

from typing import Any

from rq import Queue, Worker


def registry_count(registry: Any) -> int:
    return registry.get_job_count(cleanup=False)


def live_workers(queue: Queue) -> list[Worker]:
    """`Worker.all(queue=queue)` for the workers that are there."""
    connection = queue.connection
    keys = [key for key in Worker.all_keys(queue=queue) if connection.exists(key)]
    return [worker for key in keys if (worker := Worker.find_by_key(key, connection=connection)) is not None]
