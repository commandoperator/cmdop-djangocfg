"""
Telegram Shortcut Functions.

Convenience functions for common notification patterns.
All functions use default config and fail silently. Bare tags (<b>, <i>, <code>, <pre>) in a message stay markup; anything
else in it, in the links and in the context is text, so what a stranger typed cannot become a link or break the message.
"""

from .formatters import EMOJI_MAP, context_html, escape_html, links_html, plain_markup
from .queue import MessagePriority
from .types import TelegramParseMode

TelegramLinks = dict[str, str]
TelegramContext = dict[str, object]


def send_error(
    error: str,
    context: TelegramContext | None = None,
    links: TelegramLinks | None = None,
    dedupe: bool = True,
) -> None:
    """
    Send error notification with HIGH priority.

    Args:
        error: Error message
        context: Optional context dict to include
        links: Optional dict of {label: url} clickable links
        dedupe: False sends every call (default: the same text is sent once per window)
    """
    try:
        from .service import DjangoTelegram

        telegram = DjangoTelegram()
        text = f"{EMOJI_MAP['error']} <b>Error</b>\n\n{plain_markup(error)}"
        if links:
            text += "\n\n" + links_html(links)
        if context:
            text += "\n\n" + context_html(context)
        telegram.send_message(
            text,
            parse_mode=TelegramParseMode.HTML,
            priority=MessagePriority.HIGH,
            fail_silently=True,
            dedupe=dedupe,
        )
    except Exception:
        pass


def send_success(
    message: str,
    details: TelegramContext | None = None,
    links: TelegramLinks | None = None,
    dedupe: bool = True,
) -> None:
    """
    Send success notification with NORMAL priority.

    Args:
        message: Success message
        details: Optional details dict to include
        links: Optional dict of {label: url} clickable links
        dedupe: False sends every call (default: the same text is sent once per window)
    """
    try:
        from .service import DjangoTelegram

        telegram = DjangoTelegram()
        text = f"{EMOJI_MAP['success']} <b>Success</b>\n\n{plain_markup(message)}"
        if links:
            text += "\n\n" + links_html(links)
        if details:
            text += "\n\n" + context_html(details)
        telegram.send_message(
            text,
            parse_mode=TelegramParseMode.HTML,
            priority=MessagePriority.NORMAL,
            fail_silently=True,
            dedupe=dedupe,
        )
    except Exception:
        pass


def send_warning(
    warning: str,
    context: TelegramContext | None = None,
    links: TelegramLinks | None = None,
    dedupe: bool = True,
) -> None:
    """
    Send warning notification with HIGH priority.

    Args:
        warning: Warning message
        context: Optional context dict to include
        links: Optional dict of {label: url} clickable links
        dedupe: False sends every call (default: the same text is sent once per window)
    """
    try:
        from .service import DjangoTelegram

        telegram = DjangoTelegram()
        text = f"{EMOJI_MAP['warning']} <b>Warning</b>\n\n{plain_markup(warning)}"
        if links:
            text += "\n\n" + links_html(links)
        if context:
            text += "\n\n" + context_html(context)
        telegram.send_message(
            text,
            parse_mode=TelegramParseMode.HTML,
            priority=MessagePriority.HIGH,
            fail_silently=True,
            dedupe=dedupe,
        )
    except Exception:
        pass


def send_info(
    message: str,
    data: TelegramContext | None = None,
    links: TelegramLinks | None = None,
    dedupe: bool = True,
) -> None:
    """
    Send informational message with NORMAL priority.

    Args:
        message: Info message
        data: Optional data dict to include
        links: Optional dict of {label: url} clickable links
        dedupe: False sends every call (default: the same text is sent once per window)
    """
    try:
        from .service import DjangoTelegram

        telegram = DjangoTelegram()
        text = f"{EMOJI_MAP['info']} <b>Info</b>\n\n{plain_markup(message)}"
        if links:
            text += "\n\n" + links_html(links)
        if data:
            text += "\n\n" + context_html(data)
        telegram.send_message(
            text,
            parse_mode=TelegramParseMode.HTML,
            priority=MessagePriority.NORMAL,
            fail_silently=True,
            dedupe=dedupe,
        )
    except Exception:
        pass


def send_stats(
    title: str,
    stats: TelegramContext,
    links: TelegramLinks | None = None,
    dedupe: bool = True,
) -> None:
    """
    Send statistics data with LOW priority.

    Args:
        title: Stats title
        stats: Stats dict to format
        links: Optional dict of {label: url} clickable links
        dedupe: False sends every call (default: the same text is sent once per window)
    """
    try:
        from .service import DjangoTelegram

        telegram = DjangoTelegram()
        text = f"{EMOJI_MAP['stats']} <b>{escape_html(title)}</b>"
        if links:
            text += "\n\n" + links_html(links)
        text += "\n\n" + context_html(stats)
        telegram.send_message(
            text,
            parse_mode=TelegramParseMode.HTML,
            priority=MessagePriority.LOW,
            fail_silently=True,
            dedupe=dedupe,
        )
    except Exception:
        pass


def send_alert(
    message: str,
    context: TelegramContext | None = None,
    links: TelegramLinks | None = None,
    dedupe: bool = True,
) -> None:
    """
    Send critical alert with CRITICAL priority.

    Args:
        message: Alert message
        context: Optional context dict to include
        links: Optional dict of {label: url} clickable links
        dedupe: False sends every call (default: the same text is sent once per window)
    """
    try:
        from .service import DjangoTelegram

        telegram = DjangoTelegram()
        text = f"{EMOJI_MAP['alert']} <b>ALERT</b>\n\n{plain_markup(message)}"
        if links:
            text += "\n\n" + links_html(links)
        if context:
            text += "\n\n" + context_html(context)
        telegram.send_message(
            text,
            parse_mode=TelegramParseMode.HTML,
            priority=MessagePriority.CRITICAL,
            fail_silently=True,
            dedupe=dedupe,
        )
    except Exception:
        pass


__all__ = [
    "TelegramLinks",
    "TelegramContext",
    "send_error",
    "send_success",
    "send_warning",
    "send_info",
    "send_stats",
    "send_alert",
]
