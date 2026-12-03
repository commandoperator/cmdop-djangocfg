"""Writing outbox rows and queueing them. Nothing here may raise into the code that saved the lead."""

from __future__ import annotations

import logging
from typing import Optional

from django.db import DEFAULT_DB_ALIAS, router, transaction

from . import conf
from .enrich import enrich, with_project
from .lead import NotionLead

logger = logging.getLogger("django_cfg.modules.django_notion")

DELIVER_TASK = "django_cfg.modules.django_notion.tasks.deliver_outbox"
NOTIFY_TASK = "django_cfg.modules.django_notion.tasks.notify_outbox"


def make_key(project: str, instance) -> str:
    return f"{project}:{instance._meta.label_lower}:{instance.pk}"


def record(key: str, target: str, lead: NotionLead, *, notify: bool = True, using: Optional[str] = None):
    """Create the outbox row (idempotent on ``key``). Runs in a savepoint so a failure cannot poison the caller's transaction.

    ``notify=False`` stamps Telegram, admin email and acknowledgement as settled on purpose: the row goes to Notion only.
    """
    from django.utils import timezone

    from .models import NotionOutbox

    defaults = {"target": target, "payload": lead.model_dump(mode="json")}
    if not notify:
        now = timezone.now()
        defaults.update(telegram_notified_at=now, email_notified_at=now, ack_notified_at=now)
    using = using or router.db_for_write(NotionOutbox)
    with transaction.atomic(using=using):
        row, _ = NotionOutbox.objects.db_manager(using).get_or_create(key=key, defaults=defaults)
    return row


def enqueue(row_id: int) -> bool:
    """Queue a delivery job. False when Redis/RQ is down: the sweeper picks the row up later."""
    try:
        import django_rq

        cfg = conf.get_notion_config()
        django_rq.get_queue(cfg.queue).enqueue(DELIVER_TASK, row_id, job_timeout=120)
        return True
    except Exception as exc:
        logger.warning("django_notion: could not queue outbox row %s (%s); the sweeper will retry", row_id, type(exc).__name__)
        return False


def enqueue_notify(row_id: int) -> bool:
    """Queue the Telegram / admin-email job (independent of delivery). False when off or Redis is down: the sweeper retries."""
    try:
        import django_rq

        cfg = conf.get_notion_config()
        if not (cfg.notify_telegram or cfg.notify_email or cfg.acknowledge):
            return False
        django_rq.get_queue(cfg.queue).enqueue(NOTIFY_TASK, row_id, job_timeout=120)
        return True
    except Exception as exc:
        logger.warning("django_notion: could not queue notification for row %s (%s); the sweeper will retry", row_id, type(exc).__name__)
        return False


def _after_commit(row_id: int, notify: bool = True) -> None:
    enqueue(row_id)
    if notify:
        enqueue_notify(row_id)


def capture(
    instance, lead: NotionLead, target: Optional[str], *,
    project: Optional[str] = None, notify: bool = True, using: Optional[str] = None,
) -> None:
    """Capture a saved source row and queue only after the relevant commits.

    Same database: write the outbox in the source transaction's savepoint.
    Different database: wait for the source commit before writing the outbox.
    The latter cannot be atomic across both databases; reconcile a committed
    source whose outbox could not be recorded. Never raise into the source save.

    ``notify=False``: Notion only, no Telegram, admin email or acknowledgement.
    """
    key = None
    try:
        from .models import NotionOutbox

        cfg = conf.get_notion_config()
        if target not in cfg.targets:
            raise ValueError(f"unknown Notion target {target!r}; configured: {sorted(cfg.targets)}")
        key = make_key(project or conf.project_name(cfg), instance)
        # post_save's alias is authoritative, including explicit save(using=).
        # Direct capture callers retain the instance/default fallback.
        source = using or getattr(getattr(instance, "_state", None), "db", None) or DEFAULT_DB_ALIAS
        destination = router.db_for_write(NotionOutbox)
        # Enrichment uses request context. Serialize now, including nested extra
        # fields; a deferred callback must not observe mutations or later requests.
        payload = (enrich(lead) if cfg.enrich else with_project(lead)).model_dump_json()

        def persist():
            try:
                row = record(key, target, NotionLead.model_validate_json(payload), notify=notify, using=destination)
                transaction.on_commit(
                    lambda: _after_commit(row.pk, notify), using=destination, robust=True,
                )
            except Exception:
                logger.exception(
                    "django_notion: lead %s was NOT recorded for Notion (the lead itself is saved)", key,
                )

        if source == destination:
            persist()
        else:
            # No destination row (and thus nothing for the sweeper) until the
            # source's outer transaction actually commits. Nested rollback
            # discards this callback with the source savepoint.
            transaction.on_commit(persist, using=source, robust=True)
    except Exception:
        logger.exception(
            "django_notion: lead %s was NOT recorded for Notion (the lead itself is saved)",
            key or getattr(instance, "pk", "?"),
        )
