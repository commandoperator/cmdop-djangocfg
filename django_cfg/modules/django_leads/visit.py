"""What the site knows about the visitor who sent a form.

    visit = visit_of(request, request.data.get("visit"))      # never raises; None when nothing is known
    hand_over(Lead(..., visit=visit))                          # travels only to a receiver with ``visit=True``

What the browser says is a visitor's claim: it is checked here field by field, and a wrong field is left out. A form never fails for it.
No IP address, user agent, coordinates, postal code or visitor id comes out of here.
"""

from __future__ import annotations

import json
import logging
import re
from datetime import datetime, timedelta, timezone as tz
from functools import lru_cache
from typing import Any, Iterable, Literal, Optional, Union
from urllib.parse import urlsplit
from zoneinfo import available_timezones

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

logger = logging.getLogger("django_cfg.modules.django_leads")

SAID_LIMIT = 64 * 1024   # characters read of the browser's part
WIRE_LIMIT = 16 * 1024   # what a receiver takes of the whole
FIRST_PAGES, LAST_PAGES = 10, 40
OLDEST, AHEAD = timedelta(days=90), timedelta(minutes=5)
CLICK_IDS = ("gclid", "gbraid", "wbraid", "fbclid", "msclkid", "ttclid", "li_fat_id", "twclid")

#: Addresses that open something for whoever has them. A site adds its own. The browser leaves them out by the same words.
PRIVATE = re.compile(
    r"/(?:[^/]*[-_])?(?:reset|password|invites?|invitations?|unsubscribe|verify|verification|confirm|confirmation|activate|activation|callback|magic|otp|tokens?|guest|oauth2?|authorize|consent|signed)(?:[-_][^/]*)?(?:/|$)", re.IGNORECASE)


class _Part(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, alias_generator=to_camel, populate_by_name=True, hide_input_in_errors=True)


class Airport(_Part):
    code: str = Field(pattern=r"^[A-Z]{3}$")
    name: str = Field(default="", max_length=120)
    km: int = Field(ge=0, le=20_000)


class Place(_Part):
    country: str = ""
    region: str = ""
    city: str = ""
    timezone: str = ""
    airport: Optional[Airport] = Field(default=None, description="The nearest one, when the project knows airports.")


class Device(_Part):
    type: Literal["", "desktop", "mobile", "tablet"] = ""
    os: str = ""
    browser: str = ""


class Touch(_Part):
    """One way in."""

    at: Optional[AwareDatetime] = None
    path: str = ""
    channel: str = ""
    referrer: str = ""
    source: str = ""
    medium: str = ""
    campaign: str = ""
    term: str = ""
    content: str = ""
    click_id: str = ""
    click_id_kind: str = ""


class Page(_Part):
    at: AwareDatetime
    path: str
    title: str = ""
    views: int = 1


class Visit(_Part):
    v: Literal[1] = 1
    place: Optional[Place] = None
    timezone: str = Field(default="", description="The browser's own zone; it wins over the one of the place.")
    device: Optional[Device] = None
    first: Optional[Touch] = None
    last: Optional[Touch] = None
    visits: Optional[int] = Field(default=None, description="In 90 days, this one counted.")
    first_seen_at: Optional[AwareDatetime] = Field(default=None, description="Never for a time on the site.")
    active_seconds: Optional[int] = Field(default=None, description="This visit; the page visible and somebody active.")
    page_count: Optional[int] = Field(default=None, description="Views of this visit, also of pages cut from the list.")
    pages: tuple[Page, ...] = ()

    def wire(self, limit: int = WIRE_LIMIT) -> dict[str, Any]:
        """Without empty fields, and the list of pages shortened in its middle until the whole fits."""
        pages = list(self.pages)
        while True:
            row = _full(self.model_copy(update={"pages": tuple(pages)}).model_dump(mode="json", by_alias=True))
            if not pages or len(json.dumps(row, ensure_ascii=False, separators=(",", ":")).encode()) <= limit:
                return row
            del pages[min(FIRST_PAGES, len(pages) // 2)]


def _full(value: Any) -> Any:
    if isinstance(value, dict):
        return {name: kept for name, item in value.items() if (kept := _full(item)) not in (None, "", {}, [])}
    return [_full(item) for item in value] if isinstance(value, list) else value


# ── one value of the browser; each returns the empty value for anything that is not what it should be ──────────────


def _text(value: Any, size: int) -> str:
    return "".join(ch if ch.isprintable() else " " for ch in value).strip()[:size] if isinstance(value, str) else ""


def _number(value: Any, low: int, high: int) -> Optional[int]:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value != value or value < low:
        return None
    return int(min(value, high))


def _time(value: Any, latest: datetime, oldest: Optional[datetime] = None) -> Optional[datetime]:
    try:
        found = datetime.fromisoformat(value).astimezone(tz.utc) if isinstance(value, str) and "T" in value else None
    except (ValueError, OverflowError):
        return None
    return found if found and found <= latest and (oldest is None or found >= oldest) else None


@lru_cache(maxsize=1)
def _zones() -> frozenset[str]:
    return frozenset(available_timezones())


def _zone(value: Any) -> str:
    return value if isinstance(value, str) and value in _zones() else ""


def _path(value: Any, private: tuple[re.Pattern, ...]) -> str:
    """Empty for an address that is not one of ours or that opens something."""
    if not isinstance(value, str) or not value.startswith("/") or value.startswith("//"):
        return ""
    # An ad whose template lacks its "?" glues the parameters onto the path.
    path = re.split(r"[?#]|(?:%20|\s)*[(&]utm_", value, maxsplit=1)[0]
    return "" if any(pattern.search(path) for pattern in private) else _text(path, 500)


def _touch(said: Any, latest: datetime, private: tuple[re.Pattern, ...], host: str) -> Optional[Touch]:
    from django_cfg.apps.tools.analytics.channels import classify

    if not isinstance(said, dict):
        return None
    at = _time(said.get("at"), latest, latest - AHEAD - OLDEST)
    if at is None:
        return None
    words = {name: _text(said.get(name), 200) for name in ("source", "medium", "campaign", "term", "content")}
    kind = said.get("clickIdKind")
    click = _text(said.get("clickId"), 513) if kind in CLICK_IDS else ""
    click = click if len(click) <= 512 else ""  # half an id is no id
    channel, referrer = classify(referrer=_text(said.get("referrer"), 2000), utm_source=words["source"], utm_medium=words["medium"],
                                 self_host=host, click_id_param=kind if click else "")
    return Touch(at=at, path=_path(said.get("path"), private), channel=str(channel), referrer=referrer[:253], click_id=click, click_id_kind=kind if click else "", **words)


def _pages(said: Any, latest: datetime, private: tuple[re.Pattern, ...]) -> tuple[Page, ...]:
    found: list[Page] = []
    for item in said[:1000] if isinstance(said, list) else ():
        if not isinstance(item, dict):
            continue
        at, path = _time(item.get("at"), latest, latest - AHEAD - OLDEST), _path(item.get("path"), private)
        if at and path:
            found.append(Page(at=at, path=path, title=_text(item.get("title"), 160), views=_number(item.get("views"), 1, 999) or 1))
    found.sort(key=lambda page: page.at)
    return tuple(found if len(found) <= FIRST_PAGES + LAST_PAGES else found[:FIRST_PAGES] + found[-LAST_PAGES:])


def _place(request: Any, airport: Optional[Airport]) -> Optional[Place]:
    from django_cfg.modules.django_visitor_geo import get_geo

    geo = get_geo(request)
    place = Place(country=geo.country, region=geo.region[:120], city=geo.city[:120], timezone=_zone(geo.timezone), airport=airport)
    return place if place != Place() else None


def _device(request: Any) -> Optional[Device]:
    from django_cfg.apps.tools.analytics.useragent import parse

    browser, system, kind = parse(request.headers.get("User-Agent", "")[:1000])
    kind = str(kind)
    return Device(type=kind, os=system, browser=browser) if kind in ("desktop", "mobile", "tablet") else None


def visit_of(request: Any, said: Any = None, *, private: Iterable[Union[str, re.Pattern]] = (), airport: Optional[Airport] = None,
             now: Optional[datetime] = None) -> Optional[Visit]:
    """The visit of whoever sends this form, or None. Never raises: the lead is worth more than what we know about its visitor.

    ``said`` is what the page's ``readVisit()`` gave, an object or its JSON. ``private`` are more addresses to leave out, as patterns.
    """
    try:
        return _visit(request, said, private, airport, now or datetime.now(tz.utc))
    except Exception as exc:  # noqa: BLE001 - see above
        logger.warning("the visit of a form was left out (%s)", type(exc).__name__)  # no value: it is a person's
        return None


def _visit(request: Any, said: Any, private: Iterable[Union[str, re.Pattern]], airport: Optional[Airport], now: datetime) -> Optional[Visit]:
    if isinstance(said, (dict, str)) and len(said if isinstance(said, str) else json.dumps(said, ensure_ascii=False)) > SAID_LIMIT:
        said = None
    if isinstance(said, str):
        try:
            said = json.loads(said)
        except ValueError:
            said = None
    said = said if isinstance(said, dict) else {}
    latest = now + AHEAD
    patterns = (PRIVATE, *(re.compile(item) if isinstance(item, str) else item for item in private))
    host = (urlsplit(request.headers.get("Origin", "")).hostname or "").removeprefix("www.")
    pages = _pages(said.get("pages"), latest, patterns)
    visit = Visit(
        place=_place(request, airport), timezone=_zone(said.get("timezone")), device=_device(request),
        first=_touch(said.get("first"), latest, patterns, host), last=_touch(said.get("last"), latest, patterns, host),
        visits=_number(said.get("visits"), 1, 999), first_seen_at=_time(said.get("firstSeenAt"), latest),
        active_seconds=_number(said.get("activeSeconds"), 0, 86_400), page_count=_number(said.get("pageCount"), 0, 9_999), pages=pages,
    )
    return visit if visit != Visit() else None
