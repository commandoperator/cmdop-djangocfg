"""A page as text for a model: parts of lines, links as numbers, and a word about everything that was left out.

``read(bytes, content_type, address) -> Page``. No network, no Django. It runs for up to about a second on the largest page: call it in a thread.

Nothing is judged unimportant. Older readers of ours kept "the article" or dropped what repeats, and lost the products of a shop without a word. Here
menus stay; a single ``<main>`` only goes first. What is not in the text (hidden elements, frames, pictures, all beyond a limit) is named with its size,
and the sizes are held against a count of the source itself (``source.count_visible``).
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from itertools import islice
from typing import Literal
from urllib.parse import urljoin, urlsplit

from .marks import MARK, begins, host_of, one_line
from .source import Hostile, count_visible, decode, is_binary, visible, without_controls
from .walk import ADDRESSES_KEPT, MAX_PAGE, NOT_SHOWN, Full, Walk, is_hidden, visible_inside

MAX_BYTES = 5 * 1024 * 1024  # a long article in Cyrillic has over 2 MiB; what a page may cost is bounded by its tags
MAX_PART = 7_400
LINKS_A_PART = 300  # new numbers; the length of a part holds them anyway
LINKS_A_PAGE = 1_000
_TYPES = {"text/html": "markup", "application/xhtml+xml": "markup", "text/plain": "plain", "text/markdown": "plain", "text/x-markdown": "plain",
          "application/json": "plain", "": "unknown"}

# ── what the caller gets ──


@dataclass(frozen=True)
class Part:
    text: str
    left_out: tuple[str, ...] = ()


@dataclass(frozen=True)
class Place:
    part: int
    line: str


@dataclass(frozen=True)
class Found:
    count: int  # lines that hold the words, also those beyond the places given
    places: tuple[Place, ...]


@dataclass(frozen=True)
class Page:
    kind: Literal["opened", "needs_script", "not_readable"]
    address: str = field(default="", repr=False)
    title: str = ""
    parts: tuple[Part, ...] = ()
    links: dict[int, str] = field(default_factory=dict, repr=False)  # number -> address
    characters: int = 0  # visible ones in the parts
    why: str = ""  # of ``not_readable``: "type", "size", "hostile", "empty"

    def show(self, part: int = 1) -> str:
        """One part as a model reads it. ``IndexError`` for a part that is not there."""
        if not 1 <= part <= len(self.parts):
            raise IndexError(part)
        this = self.parts[part - 1]
        split = urlsplit(self.address)
        place = one_line(split.netloc + split.path, 100)
        lines = [f"{self.title or '(no title)'} | {place} | part {part} of {len(self.parts)}"]
        if this.left_out:
            lines.append(f"Left out: {', '.join(this.left_out)}.")
        lines.append(this.text)
        if part < len(self.parts):
            lines.append(f"Next: part {part + 1}.")
        return "\n".join(lines)

    def find(self, text: str, *, limit: int = 20) -> Found:
        """The lines with these words, in all parts. Case and spacing do not count."""
        words = " ".join(text.split()).casefold()
        places: list[Place] = []
        count = 0
        for number, part in enumerate(self.parts, 1):
            for line in part.text.splitlines() if words else ():
                at = " ".join(line.split()).casefold().find(words)
                if at >= 0:
                    count += 1
                    if len(places) < limit:
                        places.append(Place(number, _around(" ".join(line.split()), at, len(words))))
        return Found(count, tuple(places))


def _around(line: str, at: int, length: int, room: int = 140) -> str:
    start, stop = max(0, at - room), min(len(line), at + length + room)
    return ("…" + begins(line[start:stop]) if start else line[:stop]) + ("…" if stop < len(line) else "")


def readable_type(content_type: str) -> str:
    """"markup", "plain", "unknown" (none was sent), or "" for what this reader does not take."""
    word = content_type.split(";", 1)[0].strip().lower()
    return "plain" if word.endswith("+json") else _TYPES.get(word, "")


def read(data: bytes, content_type: str, address: str) -> Page:
    sort = readable_type(content_type)
    if not sort or is_binary(data):
        return Page("not_readable", address, why="type")
    if len(data) > MAX_BYTES:
        return Page("not_readable", address, why="size")
    if sort == "unknown":
        sort = "markup" if data[:200].lstrip(b"\xef\xbb\xbf \t\r\n").startswith(b"<") else "plain"
    charset = re.search(r"charset\s*=\s*[\"']?([\w:.-]{1,40})", content_type, re.IGNORECASE)
    source, letters = decode(data, charset[1] if charset else "", markup=sort == "markup")
    source = without_controls(source)
    try:
        return _read_markup(source, letters, address) if sort == "markup" else _read_plain(source, letters, address)
    except Hostile:
        return Page("not_readable", address, why="hostile")


# ── the whole page ──

_ROOTS = frozenset({"root", "app", "__next", "__nuxt", "___gatsby", "svelte", "q-app", "react-root", "app-root", "main-app"})
_REST = "(the rest of the page: menus, header, footer)"
_ENDS = re.compile(r"</(?:body|html)\s*>", re.IGNORECASE)


def _read_markup(source: str, letters: str, address: str) -> Page:
    from lxml import etree, html

    total = count_visible(source)
    # The parser drops what follows these two; browsers show it.
    parser = html.HTMLParser(encoding="utf-8", remove_comments=True, remove_pis=True, huge_tree=True)
    walk = Walk(address)
    try:
        root = html.document_fromstring(_ENDS.sub("", source).encode("utf-8", "replace"), parser=parser)
    except (etree.ParserError, etree.XMLSyntaxError):  # nothing in it
        return _page("opened", walk, [f"{total:,} characters in broken markup"] if total else [], letters)
    if any("Excessive depth" in error.message for error in parser.error_log):
        raise Hostile("depth")
    walk.title_element = root.find(".//title")
    base = root.find(".//base[@href]")
    if base is not None:
        walk.base = _base(walk.base, base.get("href"))
    full = _walk_regions(walk, root)
    missing = total - walk.shown - walk.hidden - walk.choices
    notes = _notes(walk)
    if full:
        notes.append(f"about {max(missing, 0):,} characters after the first {MAX_PAGE:,}")
    elif missing > 0:
        notes.append(f"{missing:,} characters in broken markup")
    return _page("needs_script" if _is_shell(root, walk) else "opened", walk, notes, letters)


def _base(address: str, href: str) -> str:
    try:
        base = urljoin(address, href.strip())
    except ValueError:
        return address
    return base if host_of(base) else address


def _walk_regions(walk: Walk, root) -> bool:
    """A single ``<main>`` first, then the rest in page order. True when the page was too long."""
    main = _single_main(root)
    try:
        if main is not None:
            walk.walk(main)
        before = len(walk.lines)
        try:
            walk.walk(root, skip=main)
        finally:
            if before and len(walk.lines) > before:
                walk.lines.insert(before, ("", _REST))
    except Full:
        return True
    return False


def _single_main(root):
    """The one ``<main>`` that is shown: applications keep a hidden one for each of their screens."""
    mains = root.xpath("//main|//*[@role='main']")
    if len(mains) > 20:  # each is asked about all its parents
        return None
    shown = [node for node in mains if not any(up.tag in NOT_SHOWN or is_hidden(up, up.tag) for up in (node, *node.iterancestors()))]
    return shown[0] if len(shown) == 1 else None


def _is_shell(root, walk: Walk) -> bool:
    """A page that scripts are to fill. A short page is no shell by itself: it also needs an empty place to fill, or its own word that it needs scripts."""
    if walk.shown - visible(walk.noscript) >= 80 or root.find(".//script") is None:
        return False
    if not walk.lines:
        return True
    if "javascript" in walk.noscript.lower():
        return True
    places = islice((node for node in root.iter() if node.get("id") in _ROOTS or node.tag in _ROOTS), 2)  # each is walked through
    return any(not visible_inside(place) for place in places)


def _notes(walk: Walk) -> list[str]:
    counted = (
        (walk.hidden, "hidden character"), (walk.choices, "character of further choices in lists"), (walk.invisible, "invisible character"),
        (walk.frames, "frame"), (walk.media, "video or sound"), (walk.pictures, "picture"), (walk.odd_links, "link that cannot be opened"),
        (walk.further_links, f"link after the first {ADDRESSES_KEPT:,}"),
    )
    return [f"{count:,} {_plural(count, name)}" for count, name in counted if count]


def _plural(count: int, name: str) -> str:
    if name.startswith("link after"):
        return name if count == 1 else name.replace("link", "links", 1)
    several = {"video or sound": "videos or sounds", "character of further choices in lists": "characters of further choices in lists",
               "link that cannot be opened": "links that cannot be opened"}
    return name if count == 1 else several.get(name, name + "s")


def _read_plain(source: str, letters: str, address: str) -> Page:
    walk = Walk(address)
    walk._pre = 1
    notes = []
    try:
        walk.words(source)
        walk.flush()
    except Full:
        notes.append(f"about {max(visible(source) - walk.shown, 0):,} characters after the first {MAX_PAGE:,}")
    return _page("opened", walk, _notes(walk) + notes, letters)


# ── lines to parts ──


def _page(kind: str, walk: Walk, notes: list[str], letters: str) -> Page:
    parts, links = _cut(walk.lines, list(walk.addresses), [*notes, letters] if letters else notes)
    if kind == "opened" and not any(part.text for part in parts):
        kind = "not_readable"
    return Page(kind, walk.address, walk.title, parts, links, walk.shown, why="empty" if kind == "not_readable" else "")


def _cut(lines: list[tuple[str, str]], addresses: list[str], notes: list[str]) -> tuple[tuple[Part, ...], dict[int, str]]:
    """Parts end where lines end. Numbers are given out here, because their limit is one of a part."""
    numbers: dict[int, int] = {}
    parts: list[Part] = []
    text: list[str] = []
    bare: set[int] = set()
    size = new = 0

    def number(found: re.Match) -> str:
        nonlocal new
        host = found[2]
        if not found[1]:
            return f"[{host.strip()}] "
        index = int(found[1])
        if index not in numbers:
            if new >= LINKS_A_PART or len(numbers) >= LINKS_A_PAGE:
                bare.add(index)
                return f"[{host.strip()}] " if host else ""
            new += 1
            numbers[index] = len(numbers) + 1
        return f"[{numbers[index]}{host}] "

    def close() -> None:
        nonlocal text, bare, size, new
        without = [f"{len(bare):,} {'link' if len(bare) == 1 else 'links'} without a number"] if bare else []
        parts.append(Part("\n".join(text), tuple([*(notes if not parts else []), *without])))
        text, bare, size, new = [], set(), 0, 0

    for piece in (piece for prefix, line in lines for piece in _pieces(prefix + line)):
        length = len(piece) + piece.count("\x01") + 1  # a number may take one place more than its mark
        if text and size + length > MAX_PART:
            close()
        text.append(MARK.sub(number, piece).rstrip())
        size += length
    if text or not parts:
        close()
    return tuple(parts), {number: addresses[index] for index, number in numbers.items()}


def _pieces(line: str, room: int = MAX_PART - 200) -> list[str]:
    """A line longer than a part, cut at a space if there is one near, and never inside a mark."""
    pieces = []
    while len(line) > room:
        space = line.rfind(" ", room // 2, room)
        stop = space if space > 0 else room
        if line.rfind("\x01", 0, stop) > line.rfind("\x02", 0, stop):
            stop = line.rfind("\x01", 0, stop)
        pieces.append(line[:stop])
        line = begins(line[stop:].lstrip(" "))
    return [*pieces, line]


__all__ = ["Found", "MAX_PAGE", "Page", "Part", "Place", "read", "readable_type"]
