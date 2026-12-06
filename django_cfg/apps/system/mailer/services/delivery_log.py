"""Persist mail attempts for the email transport without requiring Mailer at import time."""

import logging
from datetime import datetime
from typing import TYPE_CHECKING, List

if TYPE_CHECKING:
    from ..models import EmailLog

logger = logging.getLogger("django_cfg.email")


def dedup_key_for(key: str, recipient: str, locale: str = "") -> str:
    """Identify a logical letter by its event, normalized address and locale."""
    return f"{key or 'adhoc'}:{(recipient or '').strip().lower()}:{locale or ''}"[:200]


def _create_rows(
    log_model: type["EmailLog"],
    key: str,
    recipients: List[str],
    subject: str,
    locale: str,
    status: str,
    user_ids: dict,
    *,
    error: str = "",
    sent_at: datetime | None = None,
) -> List["EmailLog"]:
    return log_model.objects.bulk_create([
        log_model(
            key=key or "",
            recipient=address,
            subject=(subject or "")[:255],
            locale=locale or "",
            status=status,
            error=error or "",
            user_id=user_ids.get(address.strip().lower()),
            dedup_key=dedup_key_for(key, address, locale),
            sent_at=sent_at,
        )
        for address in recipients
    ])


def open_send(
    key: str,
    recipients: List[str],
    subject: str,
    locale: str,
) -> List[int]:
    """Record queued intents before the transport runs. Return IDs for the outcome update."""
    try:
        from django.db import transaction

        from ..models import EmailLog

        addresses = [address for address in (recipients or []) if address]
        if not addresses:
            return []

        # Keep an optional log failure from breaking the caller's outer transaction.
        with transaction.atomic():
            user_ids = _user_ids_for(addresses)
            rows = _create_rows(
                EmailLog, key, addresses, subject, locale, EmailLog.Status.QUEUED, user_ids
            )
        return [row.pk for row in rows if row.pk is not None]
    except Exception as exc:
        logger.debug("Email intent not recorded: %s", exc)
        return []


def close_send(row_ids: List[int], status: str, error: str) -> None:
    """Resolve only previously opened intents, stamping the transport's acceptance time."""
    if not row_ids:
        return
    try:
        from django.db import transaction
        from django.utils import timezone

        from ..models import EmailLog

        sent = status == EmailLog.Status.SENT
        with transaction.atomic():
            EmailLog.objects.filter(pk__in=row_ids).update(
                status=status,
                error=(error or "")[:2000],
                sent_at=timezone.now() if sent else None,
            )
    except Exception as exc:
        logger.debug("Email outcome not recorded: %s", exc)


def record_send(
    key: str,
    recipients: List[str],
    subject: str,
    locale: str,
    status: str,
    error: str,
) -> None:
    """Log a known outcome when the caller did not open a queued intent."""
    try:
        from django.db import transaction
        from django.utils import timezone

        from ..models import EmailLog

        user_ids = _user_ids_for(recipients or [])
        stamp = timezone.now() if status == EmailLog.Status.SENT else None
        with transaction.atomic():
            _create_rows(
                EmailLog, key, recipients or [], subject, locale, status, user_ids,
                error=error, sent_at=stamp,
            )
    except Exception as exc:
        logger.debug("Email log skipped: %s", exc)


def _user_ids_for(recipients) -> dict:
    """Resolve the batch case-insensitively in one query; unknown addresses have no user."""
    addresses = [a.strip().lower() for a in recipients if a]
    if not addresses:
        return {}
    try:
        from django.contrib.auth import get_user_model
        from django.db.models import Q

        criteria = Q()
        for address in set(addresses):
            criteria |= Q(email__iexact=address)

        rows = get_user_model()._default_manager.filter(criteria).values_list("email", "pk")
        return {email.strip().lower(): pk for email, pk in rows}
    except Exception as exc:
        logger.debug("Email log user lookup skipped: %s", exc)
        return {}
