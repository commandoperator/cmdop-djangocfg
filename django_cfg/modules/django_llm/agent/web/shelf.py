"""The pages of one thread: which ids were given out, their numbered links, their text.

Text is kept an hour and link tables a day, so that a page can be read on and its links followed in the next message, on any worker. What is gone is
"not known any more": an id is random and is never given twice within sight of a model, so an old one cannot open another page.
"""

from __future__ import annotations

import hashlib
import logging
import secrets
import time
from dataclasses import asdict, dataclass
from typing import Any

from asgiref.sync import sync_to_async

from .text import Page, Part

log = logging.getLogger(__name__)

TEXT_KEPT = 3600
LINKS_KEPT = 24 * 3600
PAGES_KEPT = 30
_LETTERS = "abcdefghjkmnpqrstvwxyz"
_DIGITS = "23456789"


@dataclass
class Book:
    """One page as the thread knows it."""

    key: str  # the compared form of the address that was asked for
    address: str  # as it was asked for
    host: str  # that answered
    numbered: bool  # its links may be followed
    followed: bool  # a model chose it, so robots.txt counts when it is asked for again
    at: float = 0.0


def new_id(taken) -> str:
    while True:
        found = secrets.choice(_LETTERS) + secrets.choice(_DIGITS) + secrets.choice(_LETTERS)
        if found not in taken:
            return found


class Shelf:
    """`thread` empty: kept in this object only, for an agent without a chat."""

    def __init__(self, thread: str = "") -> None:
        self._thread = hashlib.sha256(thread.encode()).hexdigest()[:32] if thread else ""
        self._books: dict[str, Book] | None = None
        self._texts: dict[str, Page] = {}
        self._links: dict[str, dict[int, str]] = {}

    async def _cache(self, method: str, name: str, *args: Any) -> Any:
        """A cache that is away means "not known"; what this answer has opened it still holds itself."""
        if not self._thread:
            return None
        from django.core.cache import cache

        try:
            return await sync_to_async(getattr(cache, method))(f"django_cfg:web:thread:{self._thread}:{name}", *args)
        except Exception as exc:  # noqa: BLE001
            log.warning("web reader: the cache did not answer (%s)", type(exc).__name__)
            return None

    async def books(self) -> dict[str, Book]:
        if self._books is None:
            stored = await self._cache("get", "books")
            if self._books is None:  # two calls at once: the first one's stays
                self._books = {name: Book(**fields) for name, fields in (stored or {}).items()}
        return self._books

    async def text(self, name: str) -> Page | None:
        if name not in self._texts and (stored := await self._cache("get", f"text:{name}")):
            self._texts[name] = Page("opened", stored["address"], stored["title"], tuple(Part(text, tuple(left_out)) for text, left_out in stored["parts"]))
        return self._texts.get(name)

    async def links(self, name: str) -> dict[int, str] | None:
        if name not in self._links and (stored := await self._cache("get", f"links:{name}")) is not None:
            self._links[name] = {int(number): address for number, address in stored.items()}
        return self._links.get(name)

    async def put(self, name: str, book: Book, page: Page) -> None:
        books = await self.books()
        book.at = time.time()
        books[name] = book
        for old in sorted(books, key=lambda one: books[one].at)[:-PAGES_KEPT]:
            del books[old]
        self._texts[name], self._links[name] = page, dict(page.links)
        await self._cache("set", f"text:{name}", {"address": page.address, "title": page.title, "parts": [(part.text, part.left_out) for part in page.parts]}, TEXT_KEPT)
        await self._cache("set", f"links:{name}", self._links[name], LINKS_KEPT)
        await self.save()

    async def save(self) -> None:
        await self._cache("set", "books", {name: asdict(book) for name, book in (self._books or {}).items()}, LINKS_KEPT)


__all__ = ["Book", "Shelf", "new_id"]
