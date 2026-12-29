"""From bytes to a checked source: letters decoded, and what a browser would show counted without a tree.

The count is what ``text`` holds its own work against. A parser may move or drop what it does not expect (valid HTML without ``<body>``, words after
``</html>``), and a count taken from its tree would not know. The same pass over the tags refuses markup that is made to hold a parser up.
"""

from __future__ import annotations

import codecs
import html
import re

MAX_TAGS = 120_000
MAX_ATTRIBUTES = 2_000  # of one tag; the parser compares each with all before it, and one tag of 180,000 held it for a minute
MAX_ATTRIBUTE_WORK = 60_000_000  # the same over a page: the squares of the numbers, added up


class Hostile(ValueError):
    """Markup that would cost more than any honest page."""


# ── letters ──

# What browsers take, by Python's names. Never "utf-7" or "unicode_escape": there a text turns into other letters than a person sees.
_CHARSETS = {
    "utf-8", "utf-16", "utf-16-le", "utf-16-be", "koi8-r", "koi8-u", "mac-roman", "mac-cyrillic", "cp866", "cp874", "cp932", "cp949", "big5",
    "big5hkscs", "gb18030", "euc_jp", "iso2022_jp", *(f"cp125{n}" for n in range(9)), *(f"iso8859-{n}" for n in range(2, 17)),
}
_WIDER = {"ascii": "cp1252", "iso8859-1": "cp1252", "iso8859-9": "cp1254", "iso8859-11": "cp874", "tis-620": "cp874", "gb2312": "gb18030",
          "gbk": "gb18030", "shift_jis": "cp932", "euc_kr": "cp949"}
_BOMS = ((codecs.BOM_UTF8, "utf-8"), (codecs.BOM_UTF16_LE, "utf-16-le"), (codecs.BOM_UTF16_BE, "utf-16-be"))
_META = re.compile(rb"<meta[^>]{0,300}?charset\s{0,9}=\s{0,9}[\"']?\s{0,9}([A-Za-z0-9_:.-]{1,40})", re.IGNORECASE)
_BINARY = (b"%PDF-", b"\x89PNG", b"GIF8", b"\xff\xd8\xff", b"PK\x03\x04", b"\x1f\x8b", b"RIFF", b"\x7fELF")
UNSURE = "letters may be wrong: the page does not say how it is encoded"


def _codec(label: str) -> str | None:
    try:
        name = codecs.lookup(label.strip().strip("\"'")).name
    except (LookupError, ValueError):
        return None
    name = _WIDER.get(name, name)
    return name if name in _CHARSETS else None


def is_binary(data: bytes) -> bool:
    if data.startswith((codecs.BOM_UTF16_LE, codecs.BOM_UTF16_BE)):
        return False
    return data.startswith(_BINARY) or data.count(0) > len(data) // 50 and not _looks_utf16(data)


def _looks_utf16(data: bytes) -> bool:
    return any(data[0:400:2]) != any(data[1:400:2])  # one byte of each letter is empty


def decode(data: bytes, charset: str, *, markup: bool) -> tuple[str, str]:
    """The text and what to say about its letters. The order of browsers: mark at the start, header, ``<meta>``; then UTF-8 if it fits."""
    for mark, name in _BOMS:
        if data.startswith(mark):
            return _replacing(data[len(mark):], name)
    said = _codec(charset) if charset else None
    if said is None and markup and (meta := _META.search(data[:4096])):
        said = _codec(meta[1].decode("ascii"))
        said = "utf-8" if said and said.startswith("utf-16") else said  # it was read as ASCII just now
    if said is None or said.startswith(("cp125", "iso8859")):  # often said of pages that are UTF-8, and other letters hardly ever fit it by chance
        try:
            return data.decode("utf-8"), ""
        except UnicodeDecodeError:
            pass
    return (data.decode("cp1252", "replace"), UNSURE) if said is None else _replacing(data, said)


def _replacing(data: bytes, name: str) -> tuple[str, str]:
    text = data.decode(name, "replace")
    lost = text.count("\ufffd")
    return text, f"{lost:,} {'letter' if lost == 1 else 'letters'} that could not be read" if lost else ""


# ── what can be seen ──

_CONTROL = re.compile(r"[\x00-\x08\x0b\x0e-\x1f\x7f]")
# Zero width, direction, tags, variation selectors, fillers, private use: a person sees nothing there, a model reads it.
INVISIBLE = re.compile(
    "[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u206f\u2800\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\ufffb"
    "\ue000-\uf8ff\U0001bca0-\U0001bca3\U0001d173-\U0001d17a\U000e0000-\U000e0fff\U000f0000-\U0010ffff]"
)
_UNCOUNTED = re.compile(rf"(?:\s|\ufffd|[\x00-\x1f\x7f]|{INVISIBLE.pattern})+")


def without_controls(text: str) -> str:
    return _CONTROL.sub("", text)


def visible(text: str) -> int:
    """How many characters a person sees: no spaces, nothing invisible."""
    return len(_UNCOUNTED.sub("", text))


# ── the tags ──

SILENT = frozenset({"script", "style", "iframe", "noembed", "noframes"})  # never text on a page
_RAW = SILENT | {"title", "textarea", "xmp", "plaintext"}  # no tags inside, up to the end tag
_MARKUP = re.compile(r"<(?=[A-Za-z/!?])")
_NAME = re.compile(r"[A-Za-z][^\s/>]*+")
_ATTRIBUTE = re.compile(r"""[\s/]*+[^\s/>][^\s/>=]*+(?:\s*+=\s*+(?:"[^"]*+"|'[^']*+'|[^\s>]++))?+""")
_TAG_END = re.compile(r"[\s/]*+>?")
_COMMENT_END = re.compile("--!?>")
_CLOSING = {name: re.compile(rf"</{name}(?=[\s/>])", re.IGNORECASE) for name in _RAW}


def count_visible(source: str) -> int:
    """The visible characters of a page, hidden elements included. Raises ``Hostile``."""
    seen = tags = work = at = 0
    titles = 0
    end = len(source)
    while at < end:
        found = _MARKUP.search(source, at)
        seen += _visible_markup(source[at:found.start() if found else end])
        if found is None:
            break
        tags += 1
        if tags > MAX_TAGS:
            raise Hostile("tags")
        at = found.end()
        closing = source[at] == "/"
        name = _NAME.match(source, at + closing)
        if name is None:
            at = _after_comment(source, at)
            continue
        at, attributes = _after_tag(source, name.end())
        work += attributes * attributes
        if work > MAX_ATTRIBUTE_WORK:
            raise Hostile("attributes")
        word = name[0].lower()
        if closing or word not in _RAW:
            continue
        stop = _CLOSING[word].search(source, at)
        inside = source[at:stop.start() if stop else end]
        at = stop.start() if stop else end
        titles += word == "title"
        if word in ("textarea", "title") and not (word == "title" and titles == 1):
            seen += _visible_markup(inside)
        elif word in ("xmp", "plaintext"):
            seen += visible(inside)
    return seen


def _visible_markup(text: str) -> int:
    return visible(html.unescape(text) if "&" in text else text)


def _after_comment(source: str, at: int) -> int:
    if source.startswith("!--", at):
        if source.startswith(("!-->", "!--->"), at):
            return source.index(">", at) + 1
        ends = _COMMENT_END.search(source, at + 3)
        return ends.end() if ends else len(source)
    found = source.find(">", at)
    return found + 1 if found >= 0 else len(source)


def _after_tag(source: str, at: int) -> tuple[int, int]:
    attributes = 0
    while found := _ATTRIBUTE.match(source, at):
        at = found.end()
        attributes += 1
        if attributes > MAX_ATTRIBUTES:
            raise Hostile("attributes")
    return _TAG_END.match(source, at).end(), attributes


__all__ = ["Hostile", "INVISIBLE", "SILENT", "count_visible", "decode", "is_binary", "visible", "without_controls"]
