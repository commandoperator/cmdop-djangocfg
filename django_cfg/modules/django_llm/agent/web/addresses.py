"""Which addresses a person wrote, and whether a given one is among them.

This is what keeps a model from sending what it knows to a server of a stranger's choice: it names an address, and the address is opened only when
the same one stands in the person's own messages. What is opened is the person's spelling, never the model's.
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from dataclasses import dataclass

from .marks import host_of

LETTER_CHARS = 600
LETTER_ADDRESSES = 3
MANY_ADDRESSES = 5  # as many as an answer may open; a message with more is a list somebody made, and choosing from it would spell a secret out
_LABEL = r"[^\W_](?:[\w-]{0,61}[^\W_])?"
_ADDRESS = re.compile(
    rf"(?<![\w@./-])(?:https?://)?(?:{_LABEL}\.)+(?P<top>[^\W\d_]{{2,24}}|xn--[a-z0-9-]{{2,59}})(?![\w@-])(?::\d{{1,5}})?(?:[/?#][^\s<>\"'«»“”„`|\\^{{}}]*)?",
    re.IGNORECASE,
)
#: Endings of files that are no top-level domain: "report.pdf" is not a site. Those that are both (`.md`, `.py`) count as a site.
_FILES = frozenset("bak bmp conf csv css doc docx exe gif gz htm html ico ini jpeg jpg js json jsx lock log mp3 mp4 odt pdf php png ppt pptx rar rtf "
                   "sql svg tar toml ts tsx txt wav webp xls xlsx xml yaml yml".split())
_CLOSING = ".,;:!?…*_~"


@dataclass(frozen=True)
class Written:
    address: str  # as it will be asked for
    numbered: bool  # its links get numbers; not so for an address out of a long message, which may be somebody else's letter
    among: int = 0  # so many addresses stood in the message that none of them is opened


def found_in(text: str) -> list[str]:
    """The addresses in one message, as they stand there."""
    out = []
    for match in _ADDRESS.finditer(text):
        whole, top = match[0], match["top"]
        bare = "://" not in whole
        if bare and (top.lower() in _FILES or not (top.islower() or top.isupper())):  # "it works.Then" is a missing space
            continue
        out.append(_unclosed(whole))
    return out


def _unclosed(address: str) -> str:
    """Without the punctuation that ends the sentence around it. A bracket that the address itself opened stays."""
    while address:
        last = address[-1]
        if last in _CLOSING or (last == ")" and address.count(")") > address.count("(")) or (last == "]" and address.count("]") > address.count("[")):
            address = address[:-1]
        else:
            break
    return address


def compared(address: str) -> str:
    """The form in which two spellings are one address: no scheme, `www.`, `#place`, closing punctuation or last slash, and the host in small
    letters. Path and query are exact: `/w?id=aBc` and `/w?id=abC` are two pages."""
    text = _unclosed(address.strip().strip("<>\"'«»“”„`"))
    text = re.sub(r"^https?://", "", text, flags=re.IGNORECASE).split("#", 1)[0]
    host, rest = re.fullmatch(r"([^/?]*)(.*)", text, re.DOTALL).groups()
    host = host.casefold() if host.isascii() else host_of(f"https://{host}") or host.casefold()  # as the reader asks for it
    return host.removeprefix("www.").rstrip(".") + rest.rstrip("/")


def openable(address: str) -> str:
    return address if "://" in address else f"https://{address}"


def written(messages: Iterable[str]) -> dict[str, Written]:
    """Every address in the person's messages, by its compared form. One that stands in a short message too is not held for a letter's."""
    out: dict[str, Written] = {}
    for text in messages:
        addresses = found_in(text or "")
        count = len({compared(address) for address in addresses})
        numbered = len(text or "") <= LETTER_CHARS and count <= LETTER_ADDRESSES
        among = count if count > MANY_ADDRESSES else 0
        for address in addresses:
            key = compared(address)
            if key not in out or (numbered, not among) > (out[key].numbered, not out[key].among):
                out[key] = Written(openable(address), numbered, among)
    return out


def hosts_of(addresses: Iterable[Written], limit: int = 3) -> list[str]:
    """The newest hosts among them, to say what can be opened."""
    from django_cfg.modules.django_llm.agent.trace.place import site_host

    return list(dict.fromkeys(host for one in reversed(list(addresses)) if (host := site_host(one.address))))[:limit]


__all__ = ["LETTER_ADDRESSES", "LETTER_CHARS", "MANY_ADDRESSES", "Written", "compared", "found_in", "hosts_of", "openable", "written"]
