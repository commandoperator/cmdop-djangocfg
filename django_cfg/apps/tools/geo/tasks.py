"""RQ tasks that the schedules of `GeoConfig(map=...)` run."""

from __future__ import annotations

from .services import locating


def ask_the_map() -> dict[str, int]:
    """One short run of the queue: the next addresses that wait, at the pace of the map."""
    return locating.work_off()


def prune_map_answers(days: int = 365) -> int:
    return locating.prune(days)
