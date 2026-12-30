"""
The point of an address: from the project's own tables, else from what a map has said before, else from the map.

`locate` is for a person who waits, `locate_later` and `answers` for jobs. One address can take several questions, each wider than the one
before and asked only when that one found nothing: as it was given, without its street, and not only in its country, for some islands are
filed under another one. Each question and its answer is a row of `MapAnswer`, so a hundred homes in one village share the wider ones.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Collection, Iterable, Sequence
from datetime import timedelta
from typing import Literal, NamedTuple, get_args
from uuid import uuid4

from django.core.cache import cache
from django.utils import timezone

from . import map_memory, map_pace
from .addresses import read_many, resolve_many
from .database import plain_name
from .map_memory import ADDRESS, ANYWHERE, Question, address_question
from .maps import PLACE
from .place_names import TableNames
from .schemas import Located, PlaceDTO

logger = logging.getLogger(__name__)

Wanted = Literal["building", "street"]
_FROM_NARROW_TO_WIDE = ("building", "street", "place")

#: A person waits so long for the turn; a question that has been put in time may take its seconds.
WAIT_S = 2.0
#: Longer texts are no address, and nobody is asked for them.
MAX_LETTERS = 500
#: One run of the queue. It never sleeps longer than JOB_WAIT_S: at 4 a minute it puts one question and leaves the worker free.
RUN_S = 10.0
JOB_WAIT_S = 2.0
_RUNNING, _RUNNING_S = "geo:map:queue", 180
_ASK_AGAIN = timedelta(hours=1)
_KEY_OF_LOCATE = "~locate:"


class _Ask(NamedTuple):
    address: str
    country: str
    wanted: str  # empty: whatever the map finds


class _Seen(NamedTuple):
    """What is known of an address without asking anybody, and the question that would tell more."""

    found: Located
    question: Question | None = None
    was_missed: bool = False  # the question was answered with nothing before, and its time has come again


_LATER, _FAILED, _NOT_FOUND = Located(status="later"), Located(status="failed"), Located(status="not_found")


def locate(address: str, country: str | None, *, wanted: Wanted | None = None, refresh: bool = False) -> Located:
    """
    The point of `address`, for somebody who waits: at most two seconds for the turn at the map, else `later`, and the queue goes on with it.

    `country` is an ISO code or a name. `wanted="street"` or "building" takes nothing wider: a wider answer counts as `not_found`, and the
    question for the town alone is not put. `refresh` asks the map again for what is known.
    """
    until = time.monotonic() + WAIT_S
    job, ask = map_pace.is_job(), _an_ask(address, country, wanted)
    if refresh and not map_pace.why_off(job):
        map_memory.ask_again_now(_questions([ask])[0])
    seen = _look(ask)
    while seen.question:
        try:
            map_memory.ask_one_map(seen.question, job=job, until=until)
        except map_pace.NoTurn as no_turn:
            return _without_an_answer(ask, seen, no_turn.why)
        seen = _look(ask)
    if seen.found.status == "failed":
        _put_in({_key_of(ask): ask})
    return seen.found


def _without_an_answer(ask: _Ask, seen: _Seen, why: str) -> Located:
    if why != "off":
        _put_in({_key_of(ask): ask})
    if seen.found.status == "found":  # a suspect answer whose month is over is still the best there is
        return seen.found
    return {"off": Located(status="off"), "shut": _FAILED}.get(why, _LATER)


def locate_later(rows: Iterable[tuple[str, str, str | None]], *, wanted: Wanted | None = None) -> int:
    """
    Puts (key, address, country) into the queue and returns at once; `answers(keys)` tells later. Gives how many wait because of this call.

    The key is yours, like "home:17", and names the address from then on; the same key with another address means the new one. What is known
    already, or waits already, is not asked again.
    """
    return _put_in({str(key): _an_ask(address, country, wanted) for key, address, country in rows})


def answers(keys: Iterable[str]) -> dict[str, Located]:
    """What is known of each key, none left out: also `later`, `failed` (the queue asks again by itself) and `unknown` (never put in). Asks nobody."""
    from ..models import MapRequest

    asked = {key: str(key) for key in keys}
    rows = MapRequest.objects.in_bulk(set(asked.values()), field_name="key") if asked else {}
    _touch(MapRequest, rows.values())
    seen = dict(zip(rows, _look_many([_Ask(row.address, row.country, row.wanted) for row in rows.values()])))
    lost = [key for key, row in rows.items() if not row.is_open and seen[key].question and not seen[key].was_missed and seen[key].found.status != "found"]
    if lost:  # answered once, and the answer is deleted or the places in the tables are others now
        MapRequest.objects.filter(key__in=lost).update(is_open=True, next_at=timezone.now())
    is_off = bool(map_pace.why_off(job=True))
    return {key: _told(rows[name], seen[name], is_off) if name in rows else Located(status="unknown") for key, name in asked.items()}


def _told(row, seen: _Seen, is_off: bool) -> Located:
    if seen.was_missed and not row.is_open:
        return _NOT_FOUND  # it may be asked again, but nobody has put it in again
    if seen.found.status in ("later", "failed") and is_off:
        return Located(status="off")
    return seen.found


# --- The queue ---------------------------------------------------------------


def _an_ask(address: str, country: str | None, wanted: str | None) -> _Ask:
    if wanted is not None and wanted not in get_args(Wanted):
        raise ValueError(f"wanted={wanted!r}: 'building', 'street' or None.")
    return _Ask(address_question(address or "").text, address_question(country or "").text[:100], wanted or "")


def _key_of(ask: _Ask) -> str:
    return _KEY_OF_LOCATE + Question(ask.wanted, ask.address, ask.country.casefold()).key


def _put_in(asks: dict[str, _Ask]) -> int:
    from ..models import MapRequest

    if too_long := next((key for key in asks if len(key) > 200), None):
        raise ValueError(f"A key has 200 letters at most: {too_long[:40]!r}...")
    now, new, waiting = timezone.now(), [], 0
    there = MapRequest.objects.in_bulk(asks, field_name="key") if asks else {}
    for (key, ask), seen in zip(asks.items(), _look_many(list(asks.values()))):
        row = there.get(key)
        is_open = seen.question is not None or seen.found.status == "failed"
        if row is None:
            new.append(MapRequest(key=key, **ask._asdict(), is_open=is_open, next_at=now, used_at=now))
        elif _Ask(row.address, row.country, row.wanted) != ask or (is_open and not row.is_open):
            MapRequest.objects.filter(pk=row.pk).update(**ask._asdict(), is_open=is_open, next_at=now, used_at=now)
        else:
            continue
        waiting += is_open
    MapRequest.objects.bulk_create(new, ignore_conflicts=True, batch_size=500)
    return waiting


def work_off(seconds: float = RUN_S) -> dict[str, int]:
    """One short run of the queue, for the scheduled task and the command. A second one beside it does nothing."""
    from ..models import MapRequest

    done = {"settled": 0, "waiting": 0}
    token = uuid4().hex
    if map_pace.why_off(job=True) or not _start(token):
        return done
    try:
        until = time.monotonic() + seconds
        while time.monotonic() < until:
            row = MapRequest.objects.filter(is_open=True, next_at__lte=timezone.now()).order_by("next_at", "id").first()
            if row is None or not _work_on(row, until):
                break
            done["settled"] += 1
    finally:
        _stop(token)
    done["waiting"] = MapRequest.objects.filter(is_open=True).count()
    return done


def _work_on(row, until: float) -> bool:
    """False ends the run: it is not our turn, or the map is down and the next address would fare no better. The row then stays the first."""
    from ..models import MapRequest

    ask, has_asked = _Ask(row.address, row.country, row.wanted), False
    seen = _look(ask)
    while seen.question:
        try:
            map_memory.ask_one_map(seen.question, job=True, until=min(until, time.monotonic() + JOB_WAIT_S))
        except map_pace.NoTurn:
            return False
        has_asked, seen = True, _look(ask)
    failed = seen.found.status == "failed"
    # Not when the project has given the key another address meanwhile.
    same = MapRequest.objects.filter(pk=row.pk, **ask._asdict())
    same.update(next_at=timezone.now() + _ASK_AGAIN) if failed else same.update(is_open=False)
    return not (failed and has_asked)


def _start(token: str) -> bool:
    try:
        return bool(cache.add(_RUNNING, token, _RUNNING_S))
    except Exception as error:  # noqa: BLE001 - Redis is away: whether another run is at work is not known
        logger.warning("Geo: the queue to the map does not run, the cache is away (%s)", type(error).__name__)
        return False


def _stop(token: str) -> None:
    try:
        if cache.get(_RUNNING) == token:
            cache.delete(_RUNNING)
    except Exception as error:  # noqa: BLE001 - it ends by itself
        logger.debug("Geo: the mark of the run stays until it ends (%s)", type(error).__name__)


def prune(days: int) -> int:
    """Deletes what nobody has needed for so many days. An address that waits stays."""
    from ..models import MapAnswer, MapRequest

    before = timezone.now() - timedelta(days=days)
    requests, _ = MapRequest.objects.filter(is_open=False, used_at__lt=before).delete()
    rows, _ = MapAnswer.objects.filter(used_at__lt=before).delete()
    return requests + rows


def _touch(model, rows: Iterable) -> None:
    now = timezone.now()
    if stale := [row.pk for row in rows if row.used_at < now - map_memory.USED_AT_LEAST_EVERY]:
        model.objects.filter(pk__in=stale).update(used_at=now)


# --- What is known -----------------------------------------------------------


def _look(ask: _Ask) -> _Seen:
    return _look_many([ask])[0]


def _look_many(asks: Sequence[_Ask]) -> list[_Seen]:
    if not asks:
        return []
    questions = _questions(asks)
    every = {question for of_one in questions for question in of_one}
    own = _own_places([question for question in every if question.kind == ADDRESS])
    rows = map_memory.remembered(every - own.keys())
    return [_known(ask, of_one, own, rows) for ask, of_one in zip(asks, questions)]


def _known(ask: _Ask, questions: Sequence[Question], own: dict[Question, PlaceDTO], rows: dict) -> _Seen:
    for question in questions:
        if place := own.get(question):
            return _Seen(_of_our_own(place) if _is_narrow_enough(PLACE, ask.wanted) else _NOT_FOUND)
        row = rows.get(question.key)
        is_open = map_memory.is_open(row)
        if row is None or row.status == "asking" or map_memory.is_unsure(row):
            return _Seen(_LATER, question)
        if row.status == "failed":
            return _Seen(_FAILED, question if is_open else None)
        if row.status == "found" and _is_narrow_enough(row.precision, ask.wanted):
            return _Seen(map_memory.located(row), question if is_open else None)
        if is_open:
            return _Seen(_LATER, question, was_missed=True)
    return _Seen(_NOT_FOUND)


def _is_narrow_enough(precision: str, wanted: str) -> bool:
    return not wanted or _FROM_NARROW_TO_WIDE.index(precision) <= _FROM_NARROW_TO_WIDE.index(wanted)


def _questions(asks: Sequence[_Ask]) -> list[list[Question]]:
    """For each address what the map is asked, from narrow to wide. Nothing for an empty text and for a country alone."""
    names = TableNames()
    read = read_many([(ask.address, ask.country or None) for ask in asks], names)
    return [_questions_of(ask, named.reading, names) for ask, named in zip(asks, read)]


def _questions_of(ask: _Ask, reading, names: TableNames) -> list[Question]:
    if len(ask.address) < 2 or len(ask.address) > MAX_LETTERS or (reading.country and not reading.parts):
        return []
    code = (names.iso2(reading.country.id) if reading.country else None) or _as_code(ask.country)
    parts = [part.text for part in reading.parts] or [part.strip() for part in ask.address.split(",") if part.strip()]
    country, has_country = [reading.country.name] if reading.country else [], reading.country_in_address
    if reading.country and not has_country and (width := _country_in_other_words(parts, reading.country, names)):
        parts, country, has_country = parts[:-width], [", ".join(parts[-width:])], True
        if not parts:
            return []
    questions = [address_question(ask.address, code)]
    widest = ask.address if has_country else ", ".join([ask.address, *country])
    if not ask.wanted and len(parts) > 1:
        widest = ", ".join([*parts[1:], *country])
        questions.append(address_question(widest, code))
    if code:
        questions.append(Question(ANYWHERE, address_question(widest).text, code))
    return questions


def _country_in_other_words(parts: Sequence[str], country: PlaceDTO, names: TableNames) -> int:
    """How many parts at the end are the country, written as none of our spellings: it is not added a second time."""
    widths = range(min(2, len(parts)), 0, -1)
    return next((width for width in widths if names.is_country_in_other_words(plain_name(" ".join(parts[-width:])), country)), 0)


def _as_code(country: str) -> str:
    """For a country that our tables lack."""
    return country.upper() if len(country) == 2 and country.isascii() and country.isalpha() else ""


def _own_places(questions: Collection[Question]) -> dict[Question, PlaceDTO]:
    """Those that name a place of our tables and nothing more: the map would only say again where it is."""
    found = resolve_many([(question.text, question.country or None) for question in questions])
    return {
        question: one.place for question, one in zip(questions, found)
        if one.status == "exact" and one.place.table != "country" and not one.rest and one.place.latitude is not None and one.place.longitude is not None
    }


def _of_our_own(place: PlaceDTO) -> Located:
    names = ", ".join([place.name, *(wider.name for wider in place.parents)])
    return Located(
        status="found", latitude=place.latitude, longitude=place.longitude, precision=PLACE, source="local", display_name=names,
        verdict="fits", reason="near_place", km=0.0,
    )


__all__ = ["Wanted", "answers", "locate", "locate_later", "prune", "work_off"]
