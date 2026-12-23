"""Telegram refuses a text over 4096 characters and a caption over 1024, and then the whole message is lost. Too long is cut here.

Telegram counts what the reader sees (tags and escapes do not count) in UTF-16 units: an emoji is two. A cut inside markup
would be refused too, so a text that has to be cut goes out plain. The middle goes: the start says what happened, and the
last lines of a traceback say why.
"""

from __future__ import annotations

import html
import re

TEXT_LIMIT = 4096
CAPTION_LIMIT = 1024
_TAG = re.compile(r"</?[a-zA-Z][^<>]*>")
_ESCAPED = re.compile(r"\\([_*\[\]()~`>#+\-=|{}.!\\])")


def units(text: str) -> int:
    return len(text.encode("utf-16-le", "surrogatepass")) // 2


def plain(text: str, parse_mode: str | None) -> str:
    """What the reader sees (for Markdown the marks stay: they are few)."""
    if parse_mode == "HTML":
        return html.unescape(_TAG.sub("", text))
    if parse_mode in ("Markdown", "MarkdownV2"):
        return _ESCAPED.sub(r"\1", text)
    return text


def _take(text: str, room: int, end: bool = False) -> str:
    raw = text.encode("utf-16-le", "surrogatepass")
    piece = raw[-room * 2:] if end else raw[: room * 2]
    return piece.decode("utf-16-le", "ignore")  # half an emoji at the edge goes


def fit(text: str, parse_mode: str | None, limit: int) -> tuple[str, str | None]:
    """`(text, parse_mode)` that Telegram takes: unchanged when it fits, else plain with the middle cut out."""
    seen = plain(text, parse_mode)
    size = units(seen)
    if size <= limit:
        return text, parse_mode
    note = f"\n\n[... {size - limit} or more characters cut ...]\n\n"
    room = limit - units(note)
    head = room // 2
    return f"{_take(seen, head)}{note}{_take(seen, room - head, end=True)}", None
