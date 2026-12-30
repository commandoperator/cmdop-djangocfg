"""From the parser's tree to lines: words, links, cards, tables, fields, and a count of what is not shown."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from urllib.parse import urldefrag, urljoin, urlsplit

from .marks import HEAD, MARK, clean_text, defuse, host_of, one_line
from .source import INVISIBLE, SILENT, visible

MAX_PAGE = 500_000
ADDRESSES_KEPT = 5_000
_ADDRESS_LENGTH = 2_048  # what ``fetch`` opens

_BLOCKS = frozenset(
    "address article aside blockquote body caption center dd details dialog dir div dl dt fieldset figcaption figure footer form frameset h1 h2 h3 h4 h5 h6 "
    "header hgroup hr html legend li listing main menu nav ol optgroup option p plaintext pre search section summary table tbody tfoot thead tr ul xmp br"
    .split()
)
_NEW_LINE = re.compile("\r\n|[\n\r\x0c\x85\u2028\u2029]")
_HEADINGS = {f"h{n}": "#" * n + " " for n in range(1, 7)}
_FRAMES = frozenset({"iframe", "frame", "object", "embed"})
_MEDIA = frozenset({"video", "audio"})
NOT_SHOWN = _FRAMES | _MEDIA | {"canvas", "datalist", "noembed", "noframes"}  # their content is for browsers that cannot show them
_CONTAINERS = frozenset({"li", "article", "tr"})
_PRE = frozenset({"pre", "listing", "xmp", "plaintext"})


class Full(Exception):
    """The page has reached its limit."""


@dataclass
class _Container:
    tag: str
    start: int
    leaf: bool = True  # no other container and no listing inside
    cells: list[tuple[int, int, int]] = field(default_factory=list)  # first line, colspan, rowspan


@dataclass
class _Link:
    index: int | None
    shown: int  # visible characters of the page when it began
    letters: int
    first: bool  # the address has not stood on the page before


class Walk:
    """One pass over the tree without recursion: words gather in ``cur`` until a block ends the line."""

    def __init__(self, address: str) -> None:
        self.address = urldefrag(address)[0]
        self.base = self.address
        self.host = host_of(address)
        self.lines: list[tuple[str, str]] = []  # prefix, line
        self.addresses: dict[str, int] = {}
        self.title = ""
        self.shown = self.hidden = self.choices = self.invisible = self.size = 0
        self.frames = self.media = self.pictures = self.odd_links = self.further_links = 0
        self.noscript = ""
        self.title_element = None
        self._cur: list[str] = []
        self._prefix = self._picture = ""  # of the pictures inside a link or a button: the first name
        self._pre = self._inline = self._noscript = self._letters = self._gathered = 0
        self._containers: list[_Container] = []
        self._links: list[_Link] = []
        self._buttons: list[tuple[int, int]] = []
        self._tables: list[dict[int, tuple[int, str]]] = []  # column -> rows still covered, text

    # words

    def words(self, text: str | None) -> None:
        if not text:
            return
        clean = clean_text(text)
        self.invisible += len(INVISIBLE.findall(text)) if len(clean) != len(text) else 0
        if self._links:
            self._letters += sum(map(str.isalpha, clean[:200]))
        if self._noscript:
            self.noscript += clean[: max(0, 2_000 - len(self.noscript))]
        if not self._pre or self._inline:
            seen = visible(clean)
            self.shown += seen
            self._cur.append(clean)
            self._gather(seen)
            return
        for number, line in enumerate(_NEW_LINE.split(clean)):
            if number:
                self.flush()
            self.shown += visible(line)
            self._cur.append(line)

    def _gather(self, letters: int) -> None:
        """A line that is longer than a page ends the walk now, and not when its block ends."""
        self._gathered += letters
        if self._gathered > 1.2 * MAX_PAGE:
            self.flush()

    def flush(self) -> None:
        self._gathered = 0
        raw = "".join(self._cur)
        if not visible(MARK.sub("", raw)):  # nothing but the number of a link whose words come in the next block
            self._cur = [MARK.search(raw)[0]] if "\x01" in raw else []
            return
        line = defuse(raw.rstrip().expandtabs(4), code=True) if self._pre else defuse(" ".join(raw.split(None, MAX_PAGE)[:MAX_PAGE]))
        if self.size + len(line) > MAX_PAGE:
            line = line[: max(0, MAX_PAGE - self.size)]
            line = line[: line.rfind("\x01")] if line.rfind("\x01") > line.rfind("\x02") else line
            self.shown -= visible(MARK.sub("", raw)) - visible(MARK.sub("", line))
            self.lines.append((self._prefix, line))
            raise Full
        self.size += len(line) + 1
        self.lines.append((self._prefix, line))
        self._prefix, self._cur = "", []

    def _break(self) -> None:
        if self._inline:
            self._cur.append(" ")
        else:
            self.flush()

    # elements

    def walk(self, root, skip=None) -> None:
        from lxml import etree

        events = etree.iterwalk(root, events=("start", "end"))
        passed = None
        for event, element in events:
            if event == "start":
                if element is skip or not self.start(element):
                    passed = element
                    events.skip_subtree()
                else:
                    self.words(element.text)
                continue
            if element is passed:
                passed = None
            else:
                self.end(element)
            if element is not root:
                self.words(element.tail)
        self.flush()

    def start(self, element) -> bool:
        """False: nothing inside is walked."""
        tag = element.tag
        if tag in SILENT and tag not in _FRAMES:
            return False
        if tag == "title":
            self._title(element)
            return False
        if tag == "meta":
            self._refresh(element)
        if tag == "input":
            self._input(element)
            return False
        if is_hidden(element, tag) or tag in NOT_SHOWN:
            self._leave_out(element, tag)
            return False
        if tag in ("select", "textarea"):
            self._field(element, tag)
            return False
        if tag in _BLOCKS:
            self._block(element, tag)
        elif tag in ("td", "th"):
            self._cell(element)
        elif tag in ("a", "area"):
            self._link(element)
        elif tag == "img":
            self.pictures += 1
            self._picture = self._picture or element.get("alt") or ""
        elif tag == "svg":
            self._picture = self._picture or element.get("aria-label") or ""
        elif tag == "button":
            self._picture = ""
            self._buttons.append((len(self._cur), self.shown))
            self._cur.append(" (button: ")
            self._inline += 1
        elif tag == "noscript":
            self._noscript += 1
        return True

    def end(self, element) -> None:
        tag = element.tag
        if tag in _BLOCKS:
            self._break()
            if tag in _CONTAINERS and not self._inline and self._containers and self._containers[-1].tag == tag:
                self._close(self._containers.pop())
            if tag in _PRE:
                self._pre -= 1
            if tag == "table" and self._tables:
                self._tables.pop()
            self._prefix = self._prefix if tag not in _HEADINGS and tag != "li" else ""
        elif tag in ("td", "th"):
            self._break()
        elif tag in ("a", "area"):
            self._end_link(element)
        elif tag == "button":
            self._end_button(element)
        elif tag == "noscript":
            self._noscript -= 1

    def _block(self, element, tag: str) -> None:
        self._break()
        if tag in _HEADINGS:
            self._prefix = self._prefix or _HEADINGS[tag]
        elif tag == "table":
            self._tables.append({})
        if tag in _PRE:
            self._pre += 1
        if self._containers and (tag in _CONTAINERS or tag in _PRE):
            self._containers[-1].leaf = False
        if tag in _CONTAINERS and not self._inline:
            self._containers.append(_Container(tag, len(self.lines)))
        if tag == "li":
            self._prefix = "- "

    # cards and tables

    def _cell(self, element) -> None:
        self._break()
        if self._containers and self._containers[-1].tag == "tr":
            self._containers[-1].cells.append((len(self.lines), _span(element, "colspan", 20), _span(element, "rowspan", 100)))

    def _close(self, container: _Container) -> None:
        if container.tag == "tr":
            self._row(container)
            return
        if not container.leaf:
            return
        lines = self.lines[container.start:]
        if 2 <= len(lines) <= 8 and sum(len(line) for _, line in lines) <= 300:
            self.lines[container.start:] = [("- ", " · ".join(line for _, line in lines))]

    def _row(self, row: _Container) -> None:
        """One line for a row, with the cells that reach into it from above. A row that is a frame for half a page stays as its lines."""
        spans = self._tables[-1] if self._tables else {}
        long = row.leaf and sum(len(line) for _, line in self.lines[row.start:]) > 2_000
        if not row.leaf or long or (len(row.cells) < 2 and not spans):
            for column, (rows, text) in list(spans.items()):
                spans[column] = (rows - 1, text)
                if rows <= 1:
                    del spans[column]
            return
        starts = [start for start, _, _ in row.cells] + [len(self.lines)]
        cells: list[str] = []
        for (start, colspan, rowspan), stop in zip(row.cells, starts[1:]):
            self._from_above(cells, spans)
            text = " · ".join(line for _, line in self.lines[start:stop])
            short = MARK.sub("", text) if len(text) <= 100 else "(as before)"
            for column in range(colspan):
                if rowspan > 1 and len(cells) < 200:
                    spans[len(cells)] = (rowspan - 1, short)
                cells.append(short if column else text)
        self._from_above(cells, spans)
        before = self.lines[row.start:starts[0]]  # words that stand in no cell
        if any(cells):
            line = HEAD.sub("/", f"| {' | '.join(cells)} |")
            self.size += len(line) - sum(len(text) + 1 for _, text in self.lines[starts[0]:])  # what is repeated counts for the limit too
            if self.size > MAX_PAGE:
                raise Full
            self.lines[row.start:] = [*before, ("", line)]

    @staticmethod
    def _from_above(cells: list[str], spans: dict[int, tuple[int, str]]) -> None:
        while covered := spans.pop(len(cells), None):
            rows, text = covered
            if rows > 1:
                spans[len(cells)] = (rows - 1, text)
            cells.append(text)

    # links, buttons, fields

    def _resolve(self, href: str) -> tuple[int | None, str]:
        """The index of an address and its host if foreign; no index for what is no other page."""
        try:
            split = urlsplit(urljoin(self.base, href.strip()))
            scheme = split.scheme
            address = split._replace(netloc=split.netloc.lower(), path=split.path or ("/" if split.netloc else ""), fragment="").geturl()
        except ValueError:
            scheme = address = ""
        if address == self.address or (address and scheme not in ("http", "https")):
            return None, ""
        host = host_of(address)
        foreign = host if host != self.host else ""
        if not host or len(address) > _ADDRESS_LENGTH:
            self.odd_links += 1
            return None, foreign
        if address not in self.addresses and len(self.addresses) >= ADDRESSES_KEPT:
            self.further_links += 1
            return None, foreign
        return self.addresses.setdefault(address, len(self.addresses)), foreign

    def _link(self, element) -> None:
        self._picture = ""
        known = len(self.addresses)
        href = element.get("href")
        index, host = self._resolve(href) if href else (None, "")
        self._links.append(_Link(index, self.shown, self._letters, len(self.addresses) > known))
        if href:
            self._gather(len(host))
            self._cur.append(f" {_mark(index, host)} ")

    def _end_link(self, element) -> None:
        if not self._links:
            return
        link = self._links.pop()
        href = element.get("href") or ""
        if link.index is None:
            scheme, _, target = href.split("?", 1)[0].partition(":")
            if scheme.strip().lower() in ("mailto", "tel") and target not in "".join(self._cur[-20:]):
                self._add(f" ({one_line(target, 80)})")
            return
        nameless = self.shown == link.shown
        path = self._path(href) if nameless or self._letters - link.letters < 4 else ""
        if nameless:
            label = _label(element) or self._picture
            if not label and not link.first:  # the picture of a card whose name is the same link
                while self._cur and not visible(MARK.sub("", self._cur[-1])):
                    if "\x01" in self._cur.pop():
                        break
                return
            self._cur.append(one_line(label, 100) or path or "/")
        elif path:  # "7:36" on a film is no name of a link
            self._add(f" ({path})")

    def _path(self, href: str) -> str:
        href = href.strip()
        return one_line(urlsplit(href.split("?", 1)[0].split("#", 1)[0]).path[-40:], 40) if host_of(urljoin(self.base, href)) else ""

    def _add(self, text: str) -> None:
        """Our own words after a link: on its line, also when a block inside the link has ended that already."""
        if visible(MARK.sub("", "".join(self._cur[-20:]))) or not self.lines:
            self._cur.append(text)
            self._gather(len(text))
        else:
            prefix, line = self.lines[-1]
            self.lines[-1] = (prefix, line + text)
            self.size += len(text)

    def _end_button(self, element) -> None:
        self._inline -= 1
        start, shown = self._buttons.pop()
        if self.shown == shown:
            label = one_line(_label(element) or self._picture or element.get("value") or "", 80)
            if not label:
                del self._cur[start:]
                return
            self._cur.append(label)
        self._cur.append(") ")

    def _input(self, element) -> None:
        kind = (element.get("type") or "text").strip().lower()
        if kind == "hidden" or is_hidden(element, "input"):
            return
        if kind in ("submit", "button", "reset", "image"):
            self._cur.append(f" (button: {one_line(element.get('value') or _label(element) or kind, 80)}) ")
        else:
            self._cur.append(f" (field: {_field_name(element)}) ")

    def _field(self, element, tag: str) -> None:
        inside = visible_inside(element)
        name = _field_name(element)
        if tag == "textarea":
            self.hidden += inside
            self._cur.append(f" (field: {name}) ")
            return
        choices = [one_line("".join(option.itertext()), 80) for option in list(element.iter("option"))[:30]]
        shown = min(inside, sum(visible(choice) for choice in choices))
        self.shown += shown
        self.choices += inside - shown
        self._cur.append(f" (field: {name}; choices: {', '.join(filter(None, choices))}{', …' if inside > shown else ''}) ")

    # what is not shown

    def _leave_out(self, element, tag: str) -> None:
        self.frames += tag in _FRAMES and not is_hidden(element, tag)
        self.media += tag in _MEDIA
        self.hidden += visible_inside(element)

    def _title(self, element) -> None:
        text = "".join(element.itertext())
        if element is self.title_element:
            self.title = one_line(text, 150).replace("|", "/")
        else:  # of a drawing
            self.hidden += visible(text)

    def _refresh(self, element) -> None:
        if (element.get("http-equiv") or "").lower() == "refresh":
            target = re.search(r"url\s*=\s*[\"']?([^\"'\s]+)", element.get("content") or "", re.IGNORECASE)
            index, host = self._resolve(target[1]) if target else (None, "")
            if index is not None:
                self.lines.append(("", f"This page sends its visitors on to {_mark(index, host)} {'' if host else self.host}".rstrip()))


def _mark(index: int | None, host: str) -> str:
    """Of a link, before its number is known. Without an index only a foreign host is worth a word."""
    return f"\x01{'' if index is None else index}{f' → {host}' if host else ''}\x02" if host or index is not None else ""


def is_hidden(element, tag: str) -> bool:
    if not element.keys():
        return tag in ("template", "dialog")
    if tag in ("html", "body"):  # hidden until a script has run, against flicker
        return False
    style = element.get("style")
    if style:
        style = "".join(style[:2_000].split()).lower()
        if "display:none" in style or "visibility:hidden" in style:
            return True
    return (
        element.get("hidden", "until-found").strip().lower() != "until-found"
        or (tag == "template" and element.get("shadowrootmode") is None)
        or (tag == "dialog" and element.get("open") is None)
    )


def visible_inside(element) -> int:
    count = 0
    for node in element.iter():
        if node.tag not in SILENT:
            count += visible(node.text or "")
        if node is not element:
            count += visible(node.tail or "")
    return count


def _span(element, name: str, most: int) -> int:
    value = (element.get(name) or "").strip()
    return min(max(int(value), 1), most) if value.isascii() and value.isdigit() and len(value) < 6 else 1


def _label(element) -> str:
    return next((value for name in ("aria-label", "title", "alt") if (value := (element.get(name) or "").strip())), "")


def _field_name(element) -> str:
    return next((name for key in ("aria-label", "placeholder", "title", "name") if (name := one_line(element.get(key) or "", 80))), "?")


__all__ = ["ADDRESSES_KEPT", "Full", "MAX_PAGE", "NOT_SHOWN", "Walk", "is_hidden", "visible_inside"]
