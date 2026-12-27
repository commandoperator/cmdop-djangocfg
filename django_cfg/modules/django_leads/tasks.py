"""RQ jobs, by dotted path."""

from . import delivery


def deliver(row_id: int) -> str:
    return delivery.deliver(row_id)


def sweep(limit: int = 200) -> dict:
    return delivery.sweep(limit)
