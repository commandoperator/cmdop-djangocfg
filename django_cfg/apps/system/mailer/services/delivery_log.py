"""Persist mail attempts for the email transport without requiring Mailer at import time."""

import logging
from contextlib import contextmanager, nullcontext
from contextvars import ContextVar
from datetime import datetime
from typing import TYPE_CHECKING, Callable, Iterator, List, Optional

if TYPE_CHECKING:
    from ..models import EmailLog

logger = logging.getLogger("django_cfg.email")


class _IntentIds(list[int]):
    """Primary keys and their original Mailer writer, retained by the sending thread."""

    using: str | None = None
    on_result: Optional[Callable[[Optional[Exception]], None]] = None


_on_result: ContextVar[Optional[Callable[[Optional[Exception]], None]]] = ContextVar("django_cfg_mail_on_result", default=None)


@contextmanager
def mail_result(on_result: Optional[Callable[[Optional[Exception]], None]]) -> Iterator[None]:
    """Tell ``on_result`` what became of the letters handed over inside: None once the mail server took one, else the reason.

        with mail_result(callback):
            email.send_template(...)

    The sending methods answer True at once and send in a thread; this is called from there, once for each letter.
    """
    token = _on_result.set(on_result)
    try:
        yield
    finally:
        _on_result.reset(token)


def _tell(row_ids: List[int], status: str, error: str) -> None:
    on_result = getattr(row_ids, "on_result", None)
    if on_result is None:
        return
    try:
        on_result(None if status == "sent" else RuntimeError(error or "not sent"))
    except Exception:
        logger.exception("mail_result: the callback failed")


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
    using: str,
    error: str = "",
    sent_at: datetime | None = None,
) -> List["EmailLog"]:
    return log_model.objects.using(using).bulk_create([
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
    rows = _open_rows(key, recipients, subject, locale)
    row_ids = rows if isinstance(rows, _IntentIds) else _IntentIds(rows)
    row_ids.on_result = _on_result.get()  # here, in the caller's thread: the sending runs in another
    return row_ids


def _open_rows(key: str, recipients: List[str], subject: str, locale: str) -> List[int]:
    try:
        from django.db import router, transaction

        from ..models import EmailLog

        addresses = [address for address in (recipients or []) if address]
        if not addresses:
            return []

        # Keep an optional log failure from breaking the caller's outer transaction.
        using = router.db_for_write(EmailLog)
        user_ids = _user_ids_for(addresses)
        with transaction.atomic(using=using):
            rows = _create_rows(
                EmailLog, key, addresses, subject, locale, EmailLog.Status.QUEUED, user_ids, using=using
            )
        row_ids = _IntentIds(row.pk for row in rows if row.pk is not None)
        row_ids.using = using
        return row_ids
    except Exception as exc:
        logger.debug("Email intent not recorded: %s", exc)
        return []


def close_send(row_ids: List[int], status: str, error: str) -> None:
    """Resolve only previously opened intents, stamping the transport's acceptance time."""
    _tell(row_ids, status, error)
    if not row_ids:
        return
    try:
        from django.db import router, transaction
        from django.utils import timezone

        from ..models import EmailLog

        original_writer = row_ids.using if isinstance(row_ids, _IntentIds) else None
        using = original_writer or router.db_for_write(EmailLog)
        sent = status == EmailLog.Status.SENT
        with transaction.atomic(using=using):
            EmailLog.objects.using(using).filter(pk__in=row_ids).update(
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
        from django.db import router, transaction
        from django.utils import timezone

        from ..models import EmailLog

        using = router.db_for_write(EmailLog)
        user_ids = _user_ids_for(recipients or [])
        stamp = timezone.now() if status == EmailLog.Status.SENT else None
        with transaction.atomic(using=using):
            _create_rows(
                EmailLog, key, recipients or [], subject, locale, status, user_ids,
                using=using, error=error, sent_at=stamp,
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
        from django.db import transaction
        from django.db.models import Q

        criteria = Q()
        for address in set(addresses):
            criteria |= Q(email__iexact=address)

        rows = get_user_model()._default_manager.filter(criteria).values_list("email", "pk")
        using = rows.db
        # A failed optional lookup must not abort a transaction on the Accounts reader.
        savepoint = nullcontext() if transaction.get_autocommit(using) else transaction.atomic(using=using)
        with savepoint:
            return {email.strip().lower(): pk for email, pk in rows.using(using)}
    except Exception as exc:
        logger.debug("Email log user lookup skipped: %s", exc)
        return {}
