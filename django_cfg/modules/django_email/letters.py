"""A letter written as Markdown, as HTML and as plain text.

    letter = letter_from_markdown("Dear Ana,\n\nthe house is **free** in May. See [the plan](https://example.com/plan).")
    letter.html, letter.text

One source for both parts, rendered once, by the server, when somebody confirms the letter: what they saw is what goes out. Keep what was rendered: the same
text may look otherwise after an update. The set is the one that every
mail program shows: paragraphs, bold, italic, lists, quotes and links. The editor's `format="letter"` lets nobody type more; `letter_cases.json` holds both to it.

The text is a person's, a model's or a stranger's. Nothing of it is ever taken for HTML: the parser only names the parts, and every tag below is written here.
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from html import escape, unescape
from typing import Any
from urllib.parse import urlsplit

import mistune

#: Longer than any letter; a parser's worst case grows with the text.
MAX_CHARS = 50_000
#: The parser looks for the end of each link in all that follows: 15,000 open ones took it 42 seconds.
MAX_BRACKETS = 200

# What a letter has no use for stays the text it is: a line of dashes is a signature and no heading, four spaces are no code. Named are the rules that
# go and not the ones that stay: mistune 3.4 split the link into two rules, and a list of what stays would have lost every link without a word.
_NO_BLOCKS = frozenset({"fenced_code", "indent_code", "setex_heading", "thematic_break", "ref_link", "raw_html"})
_NO_INLINES = frozenset({"codespan", "inline_html"})
_SCHEMES = ("http", "https", "mailto")
_LOOKS_LIKE_AN_ADDRESS = re.compile(r"(?:https?://|www\.)\S+|(?<![\w@.-])(?:[\w-]+\.)+[a-z]{2,}(?:[/:?#]\S*)?", re.I)

_ENTITY = re.compile(r"&(?:#\d{1,7}|#x[0-9a-f]{1,6}|[a-z][a-z0-9]{1,31});", re.I)

_GAP = "margin:0 0 1em"
_QUOTE = "margin:0 0 1em;padding:0 0 0 1em;border-left:3px solid #cccccc;color:#555555"
_LIST = "margin:0 0 1em;padding:0 0 0 1.6em"


@dataclass(frozen=True)
class Letter:
    html: str
    text: str


def letter_from_markdown(text: str) -> Letter:
    """Both parts of the letter. Raises ``ValueError`` for a text that is no letter: more than ``MAX_CHARS`` or ``MAX_BRACKETS``."""
    if len(text) > MAX_CHARS:
        raise ValueError(f"A letter of {len(text)} characters; {MAX_CHARS} at most.")
    if text.count("[") > MAX_BRACKETS:
        raise ValueError(f"A letter with {text.count('[')} opening brackets; {MAX_BRACKETS} at most.")
    parts = _parser()(text.replace("\r\n", "\n").replace("\r", "\n").replace("\0", ""))
    return Letter(html=f'<div dir="auto">{_html(parts)}</div>', text=_text(parts).strip("\n") + "\n")


def _parser() -> mistune.Markdown:
    parser = mistune.create_markdown(renderer=None, escape=False)
    parser.block.rules = [rule for rule in parser.block.rules if rule not in _NO_BLOCKS]
    parser.inline.rules = [rule for rule in parser.inline.rules if rule not in _NO_INLINES]
    return parser


def _words(token: Mapping[str, Any]) -> str:
    """The signs of a piece of text. An editor writes `&amp;` for `&`; what comes out is escaped again where it becomes HTML."""
    return _ENTITY.sub(lambda found: unescape(found.group()), token.get("raw", ""))


def _address(raw: str) -> str | None:
    """A link's address, if a mail program may open it. A name before the host (`https://bank.example@evil.example`) is there to deceive."""
    raw = unescape(raw).strip()
    if any(ord(sign) < 33 or ord(sign) == 127 for sign in raw):
        return None
    try:
        parts = urlsplit(raw)
        host = parts.hostname
    except ValueError:
        return None
    if parts.scheme.lower() not in _SCHEMES:
        return None
    if parts.scheme.lower() == "mailto":
        return raw if "@" in parts.path else None
    return raw if host and "@" not in parts.netloc else None


def _host(address: str) -> str:
    parts = urlsplit(address if "://" in address else f"https://{address}")
    return (parts.hostname or "").lower().removeprefix("www.")


def _names_another(words: str, address: str) -> bool:
    """The words of a link are an address, and not the one it leads to."""
    if address.lower().startswith("mailto:"):
        return "@" in words and words.strip().lower() != urlsplit(address).path.lower()
    if "@" in words:
        return True
    found = _LOOKS_LIKE_AN_ADDRESS.search(words)
    try:
        return found is not None and _host(found.group()) != _host(address)
    except ValueError:
        return True


def _plain(tokens: Iterable[Mapping[str, Any]]) -> str:
    """The words of inline parts, without their looks."""
    out = []
    for token in tokens:
        kind = token["type"]
        if kind in ("linebreak", "softbreak"):
            out.append("\n")
        elif kind == "link":
            out.append(_link(token)[0])
        else:
            out.append(_plain(token["children"]) if "children" in token else _words(token))
    return "".join(out)


def _link(token: Mapping[str, Any]) -> tuple[str, str | None, str]:
    """(as text, address, words)."""
    words, address = _plain(token["children"]), _address(token["attrs"]["url"])
    if address is None:  # not ours to open: it stays as it was written, brackets and all, so that nobody misses it
        written = f"[{words}]({unescape(token['attrs']['url'])})"
        return written, None, written
    shown = address.removeprefix("mailto:") if address.lower().startswith("mailto:") else address
    if words.strip() in ("", shown, address) or _names_another(words, address):
        return shown, address, shown
    return f"{words} ({shown})", address, words


def _inline(tokens: Iterable[Mapping[str, Any]]) -> str:
    out = []
    for token in tokens:
        kind = token["type"]
        if kind in ("linebreak", "softbreak"):
            out.append("<br>\n")
        elif kind in ("strong", "emphasis"):
            tag = "strong" if kind == "strong" else "em"
            out.append(f"<{tag}>{_inline(token['children'])}</{tag}>")
        elif kind == "link":
            _, address, words = _link(token)
            inside = _inline(token["children"]) if words == _plain(token["children"]) else escape(words)
            out.append(f'<a href="{escape(address)}">{inside}</a>' if address else inside)
        else:  # words, and the words of a picture
            out.append(_inline(token["children"]) if "children" in token else escape(_words(token)))
    return "".join(out)


def _html(tokens: Iterable[Mapping[str, Any]]) -> str:
    out = []
    for token in tokens:
        kind = token["type"]
        if kind == "paragraph":
            out.append(f'<p style="{_GAP}">{_inline(token["children"])}</p>')
        elif kind == "heading":
            out.append(f'<p style="{_GAP}"><strong>{_inline(token["children"])}</strong></p>')
        elif kind == "block_quote":
            out.append(f'<blockquote style="{_QUOTE}">{_html(token["children"])}</blockquote>')
        elif kind == "list":
            start = int(token["attrs"].get("start") or 1)
            tag, more = ("ol", f' start="{start}"' if start != 1 else "") if token["attrs"]["ordered"] else ("ul", "")
            out.append(f'<{tag}{more} style="{_LIST}">{_html(token["children"])}</{tag}>')
        elif kind == "list_item":
            out.append(f"<li>{_html(token['children'])}</li>")
        elif kind == "block_text":
            out.append(_inline(token["children"]))
        elif kind != "blank_line":
            out.append(f'<p style="{_GAP}">{escape(token.get("raw", "").strip())}</p>')
    return "\n".join(out)


def _indented(text: str, first: str, rest: str) -> str:
    lines = text.split("\n")
    return "\n".join([first + lines[0], *(f"{rest}{line}".rstrip() for line in lines[1:])])


def _text(tokens: Iterable[Mapping[str, Any]]) -> str:
    out: list[str] = []
    for token in tokens:
        kind = token["type"]
        if kind in ("paragraph", "heading", "block_text"):
            out.append(_plain(token["children"]).strip("\xa0"))
        elif kind == "block_quote":
            out.append(_indented(_text(token["children"]), "> ", "> "))
        elif kind == "list":
            number, items = int(token["attrs"].get("start") or 1), []
            for item in token["children"]:
                sign = f"{number}. " if token["attrs"]["ordered"] else "- "
                body = ("\n" if token.get("tight", True) else "\n\n").join(_text([child]) for child in item["children"] if child["type"] != "blank_line")
                items.append(_indented(body, sign, " " * len(sign)))
                number += 1
            out.append("\n".join(items))
        elif kind != "blank_line":
            out.append(token.get("raw", "").strip())
    return "\n\n".join(out)


__all__ = ["MAX_CHARS", "Letter", "letter_from_markdown"]
