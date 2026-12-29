"""Where a step goes: `StepPlace`, cut down when it is made, so nobody can hold or store more than may be shown.

A site is its host and nothing else, whatever a tool gives: an address carries names, keys and searches. For every other kind the tool's
author vouches for the name, as for a label. `redact.mask_text` is not applied: it takes a long host for a key.
"""

from __future__ import annotations

import re
import unicodedata
from urllib.parse import urlsplit

import idna
from pydantic import BaseModel, ConfigDict, Field, model_validator

SITE = "site"
MAX_NAME = 80
MAX_HOST = 40
_HOST = re.compile(r"[a-z0-9._-]+")
_CUT = "…"


def site_host(address: str) -> str:
    """The host of an address or of a bare name, in ASCII, without `www.`; `""` for what is none. A backslash is read differently by
    browsers and by Python, so nothing with one is shown."""
    text = address.strip()
    if "\\" in text:
        return ""
    try:
        host = urlsplit(text if "://" in text else f"//{text}").hostname or ""
        host = (host if host.isascii() else idna.encode(host).decode("ascii")).lower().rstrip(".")  # as httpx asks for it: "faß" is not "fass"
    except (ValueError, UnicodeError):
        return ""
    if host.startswith("www.") and host.count(".") > 1:
        host = host[4:]
    return host if _HOST.fullmatch(host) else ""


def _site_name(name: str) -> str:
    if name.startswith(_CUT) and len(name) <= MAX_HOST and _HOST.fullmatch(name[1:]):
        return name  # cut before: a stored step is read again
    host = site_host(name)
    return host if len(host) <= MAX_HOST else _CUT + host[1 - MAX_HOST:]  # the end says whose site it is


def _plain_name(name: str) -> str:
    """Without control, direction and other invisible characters: a name may not rewrite the line it stands in."""
    seen = "".join(" " if c.isspace() else c for c in name if c.isspace() or unicodedata.category(c) not in ("Cc", "Cf", "Cs", "Co"))
    line = " ".join(seen.split())
    return line if len(line) <= MAX_NAME else line[: MAX_NAME - 1] + _CUT


class StepPlace(BaseModel):
    """`kind`: `search`, `site`, `document`; the widget draws a kind that it does not know by the step's verb."""

    model_config = ConfigDict(extra="ignore", frozen=True)

    kind: str = Field(pattern=r"^[a-z]{1,20}$")
    name: str | None = None
    partial: bool | None = None  # only a part of it was read; absent otherwise

    @model_validator(mode="before")
    @classmethod
    def _cut_down(cls, given):
        if not isinstance(given, dict):
            return given
        name = given.get("name")
        shown = (_site_name(name) if given.get("kind") == SITE else _plain_name(name)) if isinstance(name, str) else ""
        return {**given, "name": shown or None, "partial": True if given.get("partial") else None}


__all__ = ["MAX_HOST", "MAX_NAME", "SITE", "StepPlace", "site_host"]
