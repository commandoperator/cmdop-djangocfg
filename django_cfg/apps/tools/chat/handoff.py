"""The ready app's lead capture (`ChatConfig.handoff`): the desk the API mounts and what runs after a request is stored.

The kit (`agent.chat.handoff`) stores the row; here are the host-side parts it must not import: the project's hook by dotted path,
the email and the Telegram note. Each runs isolated: a failure is logged without contact and the lead stays.
"""

from __future__ import annotations

import logging
import threading
from html import escape

from django.core.exceptions import ImproperlyConfigured
from django.db import close_old_connections, transaction
from django.utils.module_loading import import_string

from django_cfg.apps.tools.chat.settings import chat_config
from django_cfg.core.utils.background import run_detached
from django_cfg.modules.django_llm.agent.chat.handoff import Consent, HandoffDesk, seal
from django_cfg.modules.django_llm.agent.chat.request import ChatRequest, RequestDesk, account_contact

log = logging.getLogger(__name__)


def get_desk() -> HandoffDesk | None:
    cfg = chat_config().handoff
    if cfg is None:
        return None
    from django_cfg.apps.tools.chat.models import Handoff

    return HandoffDesk(
        model=Handoff,
        consent=Consent(cfg.consent_text, cfg.consent_version),
        per_actor_day=cfg.per_actor_day,
        per_ip_day=cfg.per_ip_day,
        fields=tuple(cfg.fields),
        key=cfg.encryption_key.get_secret_value() if cfg.encryption_key is not None else None,
        on_created=notify,
    )


def get_request_desk() -> RequestDesk | None:
    """Who receives a request sent from a card: the project's `request_desk`, else with `handoff.from_account` a `Handoff` row like the form's."""
    config = chat_config()
    if config.request_desk is not None:
        return _own_desk(config.request_desk)
    cfg = config.handoff
    if cfg is None or not cfg.from_account:
        return None
    return RequestDesk(
        on_request=store_request,
        consent=Consent(cfg.consent_text, cfg.consent_version),
        contact_of=lambda user: {key: value for key, value in account_contact(user).items() if key in cfg.fields},
        per_day=cfg.per_actor_day,
    )


def _own_desk(path: str) -> RequestDesk:
    try:
        desk = import_string(path)
    except (ImportError, ValueError) as exc:
        raise ImproperlyConfigured(f"ChatConfig.request_desk: cannot import {path!r}: {exc}") from exc
    if callable(desk) and not isinstance(desk, RequestDesk):
        desk = desk()
    if not isinstance(desk, RequestDesk):
        raise ImproperlyConfigured(f"ChatConfig.request_desk: {path!r} is not a RequestDesk and does not return one.")
    return desk


def store_request(request: ChatRequest) -> str:
    """One row per card (its id is the row's), then the same hook, email and Telegram note as the form."""
    from django_cfg.apps.tools.chat.models import Handoff

    cfg = chat_config().handoff
    row, created = Handoff.objects.get_or_create(
        id=request.id,
        defaults={
            "thread_id": request.thread_id, "owner": request.user, "site": request.site, "kind": request.kind, "summary": request.text,
            "contact": seal(request.contact, cfg.encryption_key.get_secret_value() if cfg.encryption_key is not None else None),
            "consent_version": request.consent_version, "consent_language": request.language, "page": request.page,
        },
    )
    if created:
        transaction.on_commit(lambda: notify(row, request.contact), robust=True)
    return ""


def notify(row, contact: dict) -> None:
    """After commit: the project's `on_handoff(row, contact)`, then the email and the Telegram note when switched on. Independent of each other."""
    cfg = chat_config().handoff
    if cfg is None:
        return
    if cfg.on_handoff:
        try:
            import_string(cfg.on_handoff)(row, contact)
        except Exception as exc:  # noqa: BLE001 - the lead is stored; never lose it to a hook
            log.error("chat: on_handoff failed for %s (%s)", row.pk, type(exc).__name__)
    send_notes(row, contact)


def send_notes(row, contact: dict) -> None:
    """The notes that are switched on, each on its own: one that fails does not stop the other."""
    cfg = chat_config().handoff
    if cfg is not None and cfg.email:
        send_email(row, contact)
    if cfg is not None and cfg.telegram:
        send_note(row, contact)


def send_email(row, contact: dict) -> None:
    """Email the request to the team off the request path and record the outcome on the row, as `send_note` does."""
    from django_cfg.apps.tools.chat.models import Handoff
    from django_cfg.modules.django_email.service import DjangoEmailService

    Handoff.objects.filter(pk=row.pk).update(email_note=Handoff.Note.PENDING)

    def deliver() -> None:
        error: Exception | None = None
        try:
            from django_cfg.modules.django_email import get_admin_emails

            cfg = chat_config().handoff
            people = list((cfg.email_to if cfg is not None else None) or get_admin_emails())
            if not people:
                raise ValueError("no recipient: set handoff.email_to or admin_emails")
            where = " · ".join(x[:64] for x in (row.site, row.kind) if x)
            DjangoEmailService().send_now(
                f"New request from the chat{f' ({where})' if where else ''}", plain_text(row, contact), people,
                reply_to=[contact["email"]] if contact.get("email") else None, log_key="chat_request",
            )
        except Exception as exc:  # noqa: BLE001 - the lead is stored
            error = exc
        Handoff.objects.filter(pk=row.pk).update(email_note=Handoff.Note.SENT if error is None else Handoff.Note.FAILED)
        if error is not None:
            log.error("chat: request %s was NOT emailed (%s); resend it from the admin", row.pk, type(error).__name__)

    if DjangoEmailService._is_running_under_tests():
        deliver()
    else:
        run_detached(deliver, name="django-cfg-chat-request")


def send_note(row, contact: dict) -> None:
    """Queue the Telegram note and record its delivery on the row, so a request nobody heard about shows in the admin."""
    from django_cfg.apps.tools.chat.models import Handoff

    caller = threading.get_ident()

    def record(error: BaseException | None) -> None:
        # The queue's thread keeps no connection of its own. In the caller's thread (a forked worker, a refusal before the
        # queue) the connection may be inside a transaction, and closing it would break that.
        tidy = close_old_connections if threading.get_ident() != caller else lambda: None
        tidy()
        try:
            note = Handoff.Note.SENT if error is None else Handoff.Note.FAILED
            Handoff.objects.filter(pk=row.pk).update(telegram_note=note)
        finally:
            tidy()
        if error is not None:
            log.error("chat: request %s was NOT announced in Telegram (%s); resend it from the admin", row.pk, type(error).__name__)

    cfg = chat_config().handoff
    try:
        Handoff.objects.filter(pk=row.pk).update(telegram_note=Handoff.Note.PENDING)
        from django_cfg.modules.django_telegram import (
            DjangoTelegram,
            MessagePriority,
            TelegramParseMode,
        )

        DjangoTelegram().send_message(
            telegram_text(row, contact), chat_id=cfg.telegram_chat_id if cfg is not None else None,
            parse_mode=TelegramParseMode.HTML, priority=MessagePriority.CRITICAL, dedupe=False, on_result=record,
        )
    except Exception as exc:  # noqa: BLE001 - the lead is stored; not configured, no chat or a bad token
        record(exc)


def _contact_lines(contact: dict) -> list[str]:
    limits = {"name": 254, "email": 254, "phone": 254, "note": 500}
    return [f"{name}: {contact[name][:limit]}" for name, limit in limits.items() if contact.get(name)]


def plain_text(row, contact: dict) -> str:
    """The email: the same facts as the Telegram note."""
    return "\n".join([*([row.summary[:600], ""] if row.summary else []), *_contact_lines(contact), *([f"page: {row.page}"] if row.page else [])])


def telegram_text(row, contact: dict) -> str:
    """The note: summary and contact, every piece cut before it is escaped (a cut never splits an entity)."""
    where = " · ".join(escape(x[:64]) for x in (row.kind, row.site) if x)
    lines = [f"<b>New request</b>{f' ({where})' if where else ''}"]
    if row.summary:
        lines.append(escape(row.summary[:600]))
    page = [f"page: {row.page}"] if row.page else []
    return "\n".join([*lines, *(escape(line) for line in [*_contact_lines(contact), *page])])
