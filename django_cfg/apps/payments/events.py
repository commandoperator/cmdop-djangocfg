"""An event's way from the payer's request to the part that owns its subject.

Received once, stored and committed before anything else happens, then handled. An event carries no facts for us: it says
that a charge or a subscription is worth asking about. So repeats and a wrong order do no harm.
"""

from __future__ import annotations

import logging
from datetime import timedelta

from django.db.models import F
from django.utils import timezone
from django.utils.module_loading import import_string

from .contract import InboundEvent, Payer, Topic
from .gateway.models import ProviderEvent
from .gateway.payers import get_payer

logger = logging.getLogger(__name__)

#: Who owns what. A table in code, not a registration at start: a part that silently failed to register would mean that
#: people pay and get nothing.
ROUTES = {
    Topic.CHARGE: "django_cfg.apps.payments.charges.services.refresh",
    Topic.SUBSCRIPTION: "django_cfg.apps.payments.subscriptions.services.refresh",
}

#: A failed event is tried every ten minutes for this long, then once a day until it is done.
RETRY_FOR = timedelta(days=4)


def receive(payer: Payer, inbound: InboundEvent) -> str:
    """Store a verified event and handle it. Raises when handling fails; the event stays undone and is tried again."""
    if inbound.topic is None or not inbound.subject_id:
        return "ignored"
    if inbound.environment != payer.environment:
        # A test event signed with a test secret on a live key, or the reverse. Asking about its subject cannot work.
        logger.warning("payments: %s event %s is %s, our key is %s: ignored", payer.name, inbound.event_id, inbound.environment, payer.environment)
        return "ignored"
    event, _ = ProviderEvent.objects.get_or_create(
        provider=payer.name, environment=inbound.environment, event_id=inbound.event_id,
        defaults={"event_type": inbound.event_type[:128], "topic": inbound.topic, "subject_id": inbound.subject_id},
    )
    if event.processed_at:
        return "duplicate"
    handle(event, payer)
    return "handled"


def handle(event: ProviderEvent, payer: Payer | None = None) -> None:
    """Bring our record of the event's subject up to date. Safe to call again for an event that is done."""
    row = ProviderEvent.objects.filter(pk=event.pk)
    try:
        import_string(ROUTES[Topic(event.topic)])(payer or get_payer(event.provider), event.subject_id)
    except Exception as exc:
        row.update(attempts=F("attempts") + 1, error=f"{type(exc).__name__}: {exc}"[:2000])
        raise
    row.update(attempts=F("attempts") + 1, error="", processed_at=timezone.now())


def retry_undone(*, old_too: bool = False, limit: int = 200) -> int:
    """Handle again what failed. Leaves the newest two minutes alone: a request may be busy with them."""
    now = timezone.now()
    done = 0
    undone = ProviderEvent.objects.filter(processed_at=None, received_at__lt=now - timedelta(minutes=2))
    if not old_too:
        undone = undone.filter(received_at__gt=now - RETRY_FOR)
    for event in undone.order_by("attempts", "received_at")[:limit]:
        try:
            handle(event)
            done += 1
        except Exception:
            logger.exception("payments: event %s failed again (attempt %s)", event.event_id, event.attempts + 1)
    return done
