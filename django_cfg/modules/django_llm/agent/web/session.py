"""Opening pages for one answer: what may be opened, how often, and in which words the model hears of it.

A `Door` decides which addresses may be opened; the session keeps the pages (`shelf`), the limits and the texts. Every page goes out through
`untrusted`, inside a frame that a page cannot write itself, and within the chat's limit for one result, the frame included. Everything that is not
allowed gets one text: a reason would tell a hostile page, through the model, what our network holds.
"""

from __future__ import annotations

import asyncio
import re
from collections.abc import Iterable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from typing import Any, Protocol
from urllib.parse import urlsplit

from django_cfg.modules.django_llm.agent.chat.kind import untrusted
from django_cfg.modules.django_llm.agent.trace import StepPlace, report_place
from django_cfg.modules.django_llm.agent.trace.place import site_host

from . import daily
from . import fetch as web
from . import text as pages
from .addresses import Written, compared, hosts_of, openable
from .marks import begins
from .shelf import Book, Shelf, new_id
from .stored import PAGE_BEGINS, PAGE_ENDS, WEB_OPEN
from .text import Page, Part

PAGES_AN_ANSWER = 5
CHARS_AN_ANSWER = 40_000  # as much as a knowledge base may give one answer (`chat.knowledge.Caps.read_budget_chars`)
RESULT_CHARS = 12_000
_AROUND_A_PART = 900  # the notice, the frame, title, place, what was left out, how to go on
_PARSERS = ThreadPoolExecutor(max_workers=2, thread_name_prefix="web-page")  # the worst admitted page takes a second and 180 MB: two at once in a process
VISIT_SECONDS = web.CALL_SECONDS + 5  # the request and the wait for a turn to be parsed; below the 20 seconds of a reading tool

_ID = r"[a-z][2-9][a-z]"
_KNOWN = re.compile(rf"\[?({_ID})\]?(?:\s*[/#:\[]\s*(\d{{1,6}})(?:\s*→[^\]]*)?\s*\]?)?")
_BARE_NUMBER = re.compile(r"\[?#?\s*(\d{1,6})(?:\s*→[^\]]*)?\s*\]?")
_NUMBER = re.compile(r"(?<![\w\])])\[(\d{1,6})(?: → ([^\]\s]{1,253}))?\] ?")  # ours, "[5]" or "[5 → other.example]": what a page writes like it is defused in `text`
_MARK = re.compile(r"(?<![\w\])])\[(?:\d{1,6}(?: → [^\]\s]{1,253})?|→ [^\]\s]{1,253})\] ?")  # the same, and "[→ other.example]" of a link without a number

NOT_FROM_MEMORY = "Do not tell or quote what it says: you have not read it. What you know from elsewhere is not from this page; say so if you add it."
STOP = f"Say so. {NOT_FROM_MEMORY}"
TOO_MUCH = "Page limit for this answer reached ({limit}). Nothing more was read. Answer from what you read, and begin with what you did not get to. " + NOT_FROM_MEMORY
#: In front of a message that names a page. Without it a cheap model answers from memory where it thinks that it knows the page (5 of 60 answers; with it 0 of 60).
OPEN_FIRST = "[The message below names a web page. Open it with web_open before you say what it holds, also when you think you know. This site adds the line, the person did not write it.]"
TOO_MUCH_TODAY = "No more pages can be opened today. Nothing was read. " + STOP
LETTER = ("The links of this page cannot be opened, because its address came from a long message. If the person wants one of them, "
          "they can write its address themselves.")
CODE = ("The links of web pages cannot be followed in this chat, because it holds something like a code or a key. If the person wants one of them, "
        "they can write its address themselves.")


class Door(Protocol):
    def written(self, address: str) -> Written | None:
        """The address to open for what the model wrote, or None."""

    def leads_to(self, host: str) -> bool:
        """Whether a link to this host may be followed, and a page that ended there be shown."""

    def way(self, failed: set[str]) -> str:
        """What can be opened instead, for a refusal; never a host that has just failed."""


class PersonsWords:
    """In a chat: the addresses that the person wrote, and from there any link."""

    def __init__(self, addresses: dict[str, Written]) -> None:
        self._addresses = addresses

    def written(self, address: str) -> Written | None:
        return self._addresses.get(compared(address))

    def leads_to(self, host: str) -> bool:
        return True

    def way(self, failed: set[str]) -> str:
        hosts = [host for host in hosts_of((one for one in self._addresses.values() if not one.among), limit=20) if host not in failed][:3]
        if not hosts:
            return "Say so; the person can open it themselves, or write another address."
        return f"What works: open {' or '.join(hosts)} and follow the links there. If that does not open either, say so; the person can open it themselves."


class ListedHosts:
    """Without a chat nobody types an address: any address on the hosts that the project's code names, and never another host."""

    def __init__(self, hosts: Iterable[str]) -> None:
        self.hosts = tuple(dict.fromkeys(filter(None, map(site_host, hosts))))
        if not self.hosts:
            raise ValueError("web_tools(hosts=[...]) needs the hosts that may be read, like ['docs.example.com']")

    def written(self, address: str) -> Written | None:
        return Written(openable(address.strip()), True) if self.leads_to(site_host(address)) else None

    def leads_to(self, host: str) -> bool:
        return host in self.hosts

    def way(self, failed: set[str]) -> str:
        return f"Only pages of {', '.join(self.hosts[:5])} can be opened."


class Refused(Exception):
    """Nothing was read; the text says it to the model. `tried`: an address was meant and did not open. Not so for a slip of the model, like the id
    of no page: the person need not hear of it."""

    def __init__(self, text: str, *, tried: bool = False) -> None:
        super().__init__(text)
        self.tried = tried


class WebSession:
    def __init__(self, door: Door, shelf: Shelf, *, person: str = "", result_chars: int | None = None, taken: Iterable[str] = (),
                 pages: int = PAGES_AN_ANSWER, listed: Iterable[str] | None = None, links: bool = True) -> None:
        """`taken`: ids that the model can still see in the history, not to be given out again. `listed`: the only hosts that may be asked, by exact name; None: any public host.
        `links`: False where the thread holds something like a code: the pages are shown, their links have no numbers and lead nowhere, old numbers too."""
        self.door = door
        self.shelf = shelf
        self._links = links
        self.read_a_page = False  # text of a page has reached the model in this answer
        self._person = person
        self._limit = min(result_chars or RESULT_CHARS, RESULT_CHARS)
        self._taken = set(taken)
        self._pages_left = self._pages = pages
        self._chars_left = CHARS_AN_ANSWER
        self._listed = None if listed is None else tuple(listed)
        self._parts_read: dict[str, set[int]] = {}
        self._visits: dict[tuple[str, bool], asyncio.Task[tuple[str, Page]]] = {}  # under way, or failed: neither is asked for twice in an answer
        self._failed: set[str] = set()  # hosts
        self.closed = False  # by `alone`: a tool came up that nobody has judged

    # ── the two tools ──

    async def open(self, page: str, link: int | None = None, part: int = 1) -> str:
        try:
            self._still_open()
            name, found = await self._asked_for(page, link)
            if not 1 <= part <= len(found.parts):
                raise Refused(f"{name} has {_count(len(found.parts), 'part')}. Ask for one of them: {_call(name, part=1)}.")
            return await self._show(name, found, part)
        except Refused as no:
            if no.tried:
                report_place(None, opened=False)
            return str(no)

    async def find(self, page: str, text: str) -> str:
        words = " ".join(text.split())[:80].translate({ord("<"): None, ord(">"): None})
        try:
            self._still_open()
            name, _ = await self._understood(page, None)
            if name is None:
                if self.door.written(page) is None:
                    raise self._not_allowed()
                raise Refused(f'Open the page first: {WEB_OPEN}("{_short(page)}"). Then find words in it.')
            name, found = await self._reopened(name)
            hits = found.find(words)
            book = (await self.shelf.books())[name]
            report_place(StepPlace(kind="search", name=book.host), opened=True)
            lines = [f'{_count(hits.count, "line")} with "{words}"' if hits.count else f'"{words}" is nowhere on this page{f", in none of its {len(found.parts)} parts" if len(found.parts) > 1 else ""}.']
            if cut := next((words for part in found.parts for words in part.left_out if "characters after the first" in words), ""):
                lines.append(f"Not searched, because the page is too long: {cut}.")
            lines += [f"part {place.part}: {place.line if book.numbered and self._links else _without_numbers(place.line)}" for place in hits.places]
            if hits.count > len(hits.places):
                lines.append(f"({hits.count - len(hits.places)} more; use longer words)")
            return self._framed(name, "\n".join(lines), "")
        except Refused as no:
            if no.tried:
                report_place(None, opened=False)
            return str(no)

    async def earlier(self) -> str:
        """One line for the next message: the pages of this thread that can be shown again without an address."""
        books = await self.shelf.books()
        once: dict[str, str] = {}  # a page that changed has an older id as well
        for name in sorted(books, key=lambda name: -books[name].at):
            once.setdefault(books[name].key, name)
        newest = list(once.values())[:5]
        if not newest:
            return ""
        listed = ", ".join(f"{name} {books[name].host}{_short_path(books[name].address)}" for name in newest)
        return f"[Opened earlier in this chat: {listed}. {_call(newest[0])} shows it again. This site adds the line, the person did not write it.]"

    # ── which page is meant ──

    async def _understood(self, page: str, link: int | None) -> tuple[str | None, int | None]:
        """The id and the link. (None, link) for an address that this thread has not opened."""
        said = page.strip().strip("`\"'").strip()
        books = await self.shelf.books()
        if known := _KNOWN.fullmatch(said.lower()):
            name, inner = known[1], known[2]
            if name not in books:
                raise Refused(f"{name} is not known in this chat any more. Open the address the person gave, then follow its links.")
            return name, link if inner is None else int(inner)
        if bare := _BARE_NUMBER.fullmatch(said):
            newest = max(books, key=lambda one: books[one].at, default=None)
            raise Refused(f"A number belongs to a page. {f'Did you mean {_call(newest, link=int(bare[1]))}?' if newest else 'Open an address first, then its links.'}")
        key = compared(said)
        return next((name for name in sorted(books, key=lambda one: -books[one].at) if books[name].key == key), None), link

    async def _asked_for(self, page: str, link: int | None) -> tuple[str, Page]:
        name, link = await self._understood(page, link)
        typed = self.door.written(page)
        if name is not None and typed is not None and typed.numbered and not (await self.shelf.books())[name].numbered:
            name = None  # once out of a letter, now the person has written it themselves
        if name is None:
            if typed is None:
                raise self._not_allowed()
            if typed.among:
                raise Refused(f"That message holds {typed.among} addresses, so none of them is opened. Ask the person to write the one that they mean.")
            if link is not None:
                raise Refused(f'Open the page first: {WEB_OPEN}("{_short(page)}"). Then its links, by the id that you get.')
            return await self._visit(typed.address, numbered=typed.numbered, followed=not isinstance(self.door, PersonsWords))
        if link is None:
            return await self._reopened(name)
        return await self._follow(name, link)

    async def _reopened(self, name: str) -> tuple[str, Page]:
        text = await self.shelf.text(name)
        if text is not None:
            book = (await self.shelf.books())[name]
            report_place(StepPlace(kind="site", name=book.host))
            return name, text
        book = (await self.shelf.books())[name]
        return await self._visit(book.address, numbered=book.numbered, followed=book.followed)

    async def _follow(self, name: str, link: int) -> tuple[str, Page]:
        if not self._links:
            raise Refused(CODE)
        books = await self.shelf.books()
        if not books[name].numbered:
            raise Refused(LETTER)
        links = await self.shelf.links(name)
        if links is None:
            raise Refused(f"The links of {name} are not known any more. {_call(name)} opens it again and gives new numbers.")
        if link not in links:
            raise Refused(f"{name} has no link {link}: its numbers go from 1 to {len(links)}." if links else f"{name} has no links that can be opened.")
        if not self.door.leads_to(site_host(links[link])):
            raise self._not_allowed()
        return await self._visit(links[link], numbered=True, followed=True)

    # ── the visit ──

    async def _visit(self, address: str, *, numbered: bool, followed: bool) -> tuple[str, Page]:
        key, host = compared(address), site_host(address)
        books = await self.shelf.books()
        known = next((name for name in sorted(books, key=lambda one: -books[one].at) if books[name].key == key), None)
        if known is not None and books[known].numbered == numbered and (text := await self.shelf.text(known)) is not None:
            report_place(StepPlace(kind="site", name=books[known].host))
            return known, text
        report_place(StepPlace(kind="site", name=host))  # the address is allowed; the request comes now
        under_way = self._visits.get((key, numbered))
        if under_way is not None:
            return await asyncio.shield(under_way)
        task = self._visits[key, numbered] = asyncio.ensure_future(self._fetched(address, known, numbered=numbered, followed=followed))
        try:
            found = await task
        except asyncio.CancelledError:
            del self._visits[key, numbered]
            raise
        del self._visits[key, numbered]  # from now on the shelf has it
        return found

    async def _fetched(self, address: str, known: str | None, *, numbered: bool, followed: bool) -> tuple[str, Page]:
        key, host = compared(address), site_host(address)
        books = await self.shelf.books()
        await self._pay(host)
        until = asyncio.get_running_loop().time() + VISIT_SECONDS
        outcome = await web.fetch(address, listed_hosts=self._listed or (), within=self._listed, followed=followed)
        here = site_host(outcome.address) or outcome.host or host
        if outcome.kind != "opened":
            self._failed |= {host, here}
            raise self._not_opened(here, _refusal(here, outcome) or str(self._not_allowed()))
        if not self.door.leads_to(here):  # `within` has seen to it; the door has the last word
            raise self._not_opened(host, str(self._not_allowed()))
        try:
            async with asyncio.timeout_at(until):
                page = await asyncio.get_running_loop().run_in_executor(_PARSERS, pages.read, outcome.body, outcome.content_type, outcome.address)
        except TimeoutError:
            raise self._not_opened(here, _refusal(here, web.Outcome("too_slow"))) from None
        if page.kind != "opened":
            raise self._not_opened(here, _unreadable(here, page))
        page = _fitting(page, self._limit - _AROUND_A_PART)
        # The page may have changed. An id keeps its numbers for good, so changed links get a new id.
        same = known is not None and books[known].numbered == numbered and await self.shelf.links(known) == page.links
        name = known if known is not None and same else new_id({*books, *self._taken})
        await self.shelf.put(name, Book(key, address, here, numbered, followed), page)
        return name, page

    async def _pay(self, host: str) -> None:
        if self._pages_left <= 0:
            raise Refused(TOO_MUCH.format(limit=self._pages), tried=True)
        self._pages_left -= 1  # before anything is awaited: calls come several at once
        refusal = await daily.take_a_page(self._person, host)
        if refusal == "cache":
            self._failed.add(host)
            raise Refused(str(self._not_allowed()), tried=True)
        if refusal is not None:
            raise Refused(f"{host} was opened too often today. Nothing was read. {STOP}" if refusal == "site" else TOO_MUCH_TODAY, tried=True)

    # ── what the model reads ──

    async def _show(self, name: str, page: Page, part: int) -> str:
        book = (await self.shelf.books())[name]
        body = page.show(part).removesuffix(f"\nNext: part {part + 1}.")
        numbered = book.numbered and self._links
        if not numbered:
            body = _without_numbers(body)
        hints = [f"Next: {_call(name, part=part + 1)}"] if part < len(page.parts) else []
        if numbered and (first := _NUMBER.search(body)):
            number = int(first[1])
            hints.append(f"Link [{number}] is {_call(name, link=number)}")
        read = self._parts_read.setdefault(name, set())
        read.add(part)
        report_place(StepPlace(kind="site", name=book.host, partial=len(read) < len(page.parts)), opened=True)
        return self._framed(name, body, ". ".join(hints))

    def _framed(self, name: str, body: str, hint: str) -> str:
        """Inside the chat's limit with its end mark: a result that the chat cuts would lose the mark and the way on."""
        if self._chars_left <= 0:
            raise Refused(TOO_MUCH.format(limit=f"{CHARS_AN_ANSWER:,} characters"))
        self.read_a_page = True
        tail = f"\n{PAGE_ENDS}" + (f"\n{hint}" if hint else "")
        head = f"{PAGE_BEGINS}{name}\n"
        room = self._limit - len(untrusted(head + tail))
        if len(body) > room:
            body = body[: max(room - 20, 0)].rsplit("\n", 1)[0] + "\n(cut here)"
        text = untrusted(head + body + tail)
        self._chars_left -= len(text)
        return text

    def _not_opened(self, host: str, text: str) -> Refused:
        report_place(StepPlace(kind="site", name=host), opened=False)
        return Refused(text, tried=True)

    def _still_open(self) -> None:
        if self.closed:
            raise Refused("Web pages cannot be opened in this answer. Say so.")

    def _not_allowed(self) -> Refused:
        return Refused(f"This address cannot be opened here. Nothing was read. {self.door.way(self._failed)}")


def _refusal(host: str, outcome: web.Outcome) -> str:
    if outcome.kind == "too_slow":
        return f"{host} did not answer in time. Nothing was read. {STOP}"
    if outcome.kind == "not_readable":
        return f"{host} sent something that cannot be read as a page ({_WHY.get(outcome.why, 'broken')}). Nothing was read. {STOP}"
    if outcome.kind != "refused":
        return ""
    if outcome.why == "robots":
        return f"{host} does not let automatic readers open this page. Nothing was read. {STOP}"
    if outcome.status in (404, 410):
        return f"{host} has no such page ({outcome.status}). Nothing was read. {STOP}"
    if (outcome.status or 0) >= 500:
        return f"{host} has an error of its own just now ({outcome.status}). Nothing was read. {STOP}"
    return f"{host} refused an automatic reader ({outcome.status}). Nothing was read. {STOP}"


_WHY = {"type": "not text", "size": "too large", "packing": "an unknown packing", "broken": "broken", "redirects": "it only sends on", "hostile": "made to be unreadable", "empty": "a page without words"}


def _unreadable(host: str, page: Page) -> str:
    if page.kind == "needs_script":
        return f"{host} builds this page with scripts; only {page.characters} characters came. Nothing useful was read. {STOP}"
    return f"{host} sent something that cannot be read as a page ({_WHY.get(page.why, 'broken')}). Nothing was read. {STOP}"


def _without_numbers(text: str) -> str:
    """Where a link leads stays readable."""
    return _NUMBER.sub(lambda mark: f"[→ {mark[2]}] " if mark[2] else "", text)


def _fitting(page: Page, room: int) -> Page:
    """The same page in smaller parts, for a chat with a lower limit for one result."""
    if room >= pages.MAX_PART:
        return page
    room = max(room, 400)  # a mark with the longest host fits
    parts: list[Part] = []
    for part in page.parts:
        lines: list[str] = []
        cut = size = 0

        def close(first: int = len(parts)) -> None:
            nonlocal lines, cut, size
            broken = (f"{_count(cut, 'long line')} cut in pieces",) if cut else ()
            parts.append(Part("\n".join(lines), (part.left_out if len(parts) == first else ()) + broken))
            lines, cut, size = [], 0, 0

        for line in part.text.split("\n"):
            pieces = _pieces(line, room)
            for number, piece in enumerate(pieces):
                if lines and size + len(piece) + 1 > room:
                    close()
                lines.append(piece)
                size += len(piece) + 1
                cut += number == 0 and len(pieces) > 1
        close()
    return replace(page, parts=tuple(parts))


def _pieces(line: str, room: int) -> list[str]:
    """A line longer than a part, cut at a space if there is one near and never inside a mark. A listing's own "[5]" does not begin a piece."""
    pieces = []
    while len(line) > room:
        space = line.rfind(" ", room // 2, room)
        stop = space + 1 if space > 0 else room
        found = [mark.span() for mark in _MARK.finditer(line)]
        stop = next((start for start, end in found if 0 < start < stop <= end), stop)  # nor right after one: its words would stand apart
        ours = any(start == stop for start, _ in found)
        pieces.append(line[:stop].rstrip())
        line = line[stop:] if ours else begins(line[stop:].lstrip(" "))
    return [*pieces, line]


def _short_path(address: str) -> str:
    """What tells two pages of one host apart. Of a stranger's making, so only the letters of an address and few of them."""
    split = urlsplit(address)
    path = re.sub(r"[^\w/.?=&%~+-]", "", split.path.rstrip("/") + (f"?{split.query}" if split.query else ""))
    return path if len(path) <= 40 else f"{path[:18]}…{path[-20:]}"


def _call(name: str, **more: int) -> str:
    return f'{WEB_OPEN}("{name}"{"".join(f", {key}={value}" for key, value in more.items())})'


def _count(count: int, word: str) -> str:
    return f"{count} {word}" if count == 1 else f"{count} {word}s"


def _short(text: str) -> str:
    """The model's own words back to it, as short as an address."""
    return re.sub(r"[\s\"<>]+", " ", text).strip()[:200]


def ids_in(history: Iterable[dict[str, Any]]) -> set[str]:
    """The page ids that stand in the replayed results of a history."""
    begins = re.compile(rf"{re.escape(PAGE_BEGINS)}({_ID})")
    return {found for item in history for call in item.get("tool_calls") or () for found in begins.findall(str(call.get("output") or ""))}


__all__ = ["CHARS_AN_ANSWER", "PAGES_AN_ANSWER", "ListedHosts", "PersonsWords", "WebSession", "ids_in"]
