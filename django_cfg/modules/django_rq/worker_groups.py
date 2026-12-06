"""Internal group declaration for independently reserved RQ worker slots.

Queue selection remains the host's responsibility. A group is a capacity
reservation, not another queue, scheduler, or job execution engine.
"""

from __future__ import annotations

import re
from collections.abc import Collection, Iterable, Mapping
from dataclasses import dataclass

MAX_WORKER_SLOTS = 64
_GROUP_NAME = re.compile(r"[A-Za-z0-9_-]{1,48}")
_COUNT = re.compile(r"[1-9][0-9]?")


@dataclass(frozen=True, slots=True)
class WorkerGroup:
    name: str
    count: int
    queues: tuple[str, ...]


@dataclass(frozen=True, slots=True)
class WorkerSlot:
    name: str
    group: str
    queues: tuple[str, ...]


def parse_groups(
    declarations: Iterable[str],
    known_queues: Collection[str],
    *,
    allow_overlap: bool = False,
) -> tuple[WorkerGroup, ...]:
    """Validate NAME:COUNT:QUEUE[,QUEUE...] declarations before spawning."""
    groups: list[WorkerGroup] = []
    names: set[str] = set()
    assigned: set[str] = set()
    total = 0
    for declaration in declarations:
        parts = declaration.split(":")
        if len(parts) != 3:
            raise ValueError("Worker group must use NAME:COUNT:QUEUE[,QUEUE...]")
        name, count_text, queue_text = parts
        if not _GROUP_NAME.fullmatch(name):
            raise ValueError("Worker group name must contain 1–48 letters, digits, underscores or hyphens")
        if name in names:
            raise ValueError(f"Duplicate worker group: {name}")
        if not _COUNT.fullmatch(count_text):
            raise ValueError("Worker count must be a positive integer")
        count = int(count_text)
        total += count
        if total > MAX_WORKER_SLOTS:
            raise ValueError(f"At most {MAX_WORKER_SLOTS} total worker slots are supported")
        queues = tuple(queue_text.split(","))
        if any(not queue or queue not in known_queues for queue in queues):
            raise ValueError(f"Unknown or empty queue in worker group {name}")
        if len(queues) != len(set(queues)):
            raise ValueError(f"Duplicate queue within worker group {name}")
        if not allow_overlap and assigned.intersection(queues):
            raise ValueError(f"Queue overlap in worker group {name}; explicit overlap admission required")
        names.add(name)
        assigned.update(queues)
        groups.append(WorkerGroup(name, count, queues))
    if not groups:
        raise ValueError("At least one worker group is required")
    return tuple(groups)


def worker_slots(groups: tuple[WorkerGroup, ...], instance: str) -> tuple[WorkerSlot, ...]:
    """Expand validated reservations, preserving each group's queue order."""
    if not _GROUP_NAME.fullmatch(instance):
        raise ValueError("Invalid worker instance name")
    return tuple(
        WorkerSlot(f"{instance}-{group.name}-{index}", group.name, group.queues)
        for group in groups
        for index in range(1, group.count + 1)
    )


def registration_matches(
    slot: WorkerSlot, pid: int, record: Mapping[bytes | str, bytes | str], ttl: int
) -> bool:
    """Use native registration expiry; idle workers may block for minutes."""
    values = {
        key.decode() if isinstance(key, bytes) else key:
        value.decode() if isinstance(value, bytes) else value
        for key, value in record.items()
    }
    return (
        ttl > 0
        and values.get("pid") == str(pid)
        and bool(values.get("last_heartbeat"))
        and not values.get("death")
        and values.get("state") in {"idle", "busy"}
        and values.get("queues") == ",".join(slot.queues)
    )
