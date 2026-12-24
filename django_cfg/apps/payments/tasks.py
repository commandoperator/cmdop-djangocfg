"""The safety nets, run by the schedules of `PaymentsConfig.get_rq_schedules()`."""

from __future__ import annotations

from . import events
from .charges import services as charges
from .subscriptions import services as subscriptions


def sweep() -> dict[str, int]:
    """Every ten minutes: events that failed, and owners who are gone but still pay."""
    return {"events": events.retry_undone(), "ended": subscriptions.end_for_gone_owners(), "cancelled": charges.cancel_for_gone_owners()}


def compare_with_payer() -> dict[str, int]:
    """Once a day: old events that still fail, then what the payer says against what we have.

    Anything but zero means that events are being lost.
    """
    events.retry_undone(old_too=True)
    return {"subscriptions": subscriptions.compare_with_payer(), "charges": charges.compare_with_payer()}
