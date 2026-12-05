"""Commit-only knowledge indexing notification, never an inline provider call."""

import logging

from django.dispatch import Signal, receiver

log = logging.getLogger(__name__)
revision_index_requested = Signal()


def notify_index(revision_id):
    try:
        revision_index_requested.send(sender=notify_index, revision_id=revision_id)
    except Exception:
        # The approved pending row remains the durable work record.
        log.warning("Knowledge index notification unavailable; pending revision retained.")


@receiver(revision_index_requested, dispatch_uid="cfg_knowledge.index_nudge")
def _nudge(sender, revision_id, **kwargs):
    from .tasks import enqueue_index

    enqueue_index(revision_id)
