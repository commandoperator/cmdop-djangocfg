"""RQ jobs, by dotted path."""

from . import asking, delivery


def deliver(row_id: int) -> str:
    return delivery.deliver(row_id)


def ask(run_id: str, body: bytes, to: str, way: str, tries: int = 0) -> str:
    return asking.ask(run_id, body, to, way, tries)


def sweep(limit: int = 200) -> dict:
    return delivery.sweep(limit)
