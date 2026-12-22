"""The ready app's lead capture (`ChatConfig.handoff`): the desk the API mounts and what runs after a request is stored.

The kit (`agent.chat.handoff`) stores the row; here are the host-side parts it must not import: the project's hook by dotted path
and the Telegram note through `DjangoTelegram`. Each runs isolated: a failure is logged without contact and the lead stays.
"""

from __future__ import annotations

import logging
from html import escape

from django.db import close_old_connections
from django.utils.module_loading import import_string

from django_cfg.apps.tools.chat.settings import chat_config
from django_cfg.modules.django_llm.agent.chat.handoff import Consent, HandoffDesk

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


def notify(row, contact: dict) -> None:
    """After commit: the project's `on_handoff(row, contact)`, then the Telegram note when switched on. Independent of each other."""
    cfg = chat_config().handoff
    if cfg is None:
        return
    if cfg.on_handoff:
        try:
            import_string(cfg.on_handoff)(row, contact)
        except Exception as exc:  # noqa: BLE001 - the lead is stored; never lose it to a hook
            log.error("chat: on_handoff failed for %s (%s)", row.pk, type(exc).__name__)
    if cfg.telegram:
        send_note(row, contact)


def send_note(row, contact: dict) -> None:
    """Queue the Telegram note and record its delivery on the row, so a request nobody heard about shows in the admin."""
    from django_cfg.apps.tools.chat.models import Handoff

    def record(error: BaseException | None) -> None:
        close_old_connections()  # the queue's thread keeps no connection of its own
        try:
            note = Handoff.Note.SENT if error is None else Handoff.Note.FAILED
            Handoff.objects.filter(pk=row.pk).update(telegram_note=note)
        finally:
            close_old_connections()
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


def telegram_text(row, contact: dict) -> str:
    """The note: summary and contact, every piece cut before it is escaped (a cut never splits an entity)."""
    where = " · ".join(escape(x[:64]) for x in (row.kind, row.site) if x)
    lines = [f"<b>New request</b>{f' ({where})' if where else ''}"]
    if row.summary:
        lines.append(escape(row.summary[:600]))
    for name in ("name", "email", "phone"):
        if contact.get(name):
            lines.append(f"{name}: {escape(contact[name][:254])}")
    if contact.get("note"):
        lines.append(f"note: {escape(contact['note'][:500])}")
    return "\n".join(lines)
