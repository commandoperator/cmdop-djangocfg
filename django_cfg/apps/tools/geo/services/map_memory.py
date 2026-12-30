"""
What the outside maps were asked and what they said (`MapAnswer`), and how one question is put to one map.

| The map | Asked again |
|---|---|
| found it, and it fits | never by itself |
| found it far from what the address names | after 30 days |
| found a street before 2.4.299, for an address without a town | once: whether there are more of its name was not kept |
| found nothing | after 30 days, then 90, then never by itself |
| failed | after an hour, after the third time in a row after a day; never counted as a miss |

"Asked again" means: when somebody needs it then. Nothing here asks because a day has come.
"""

from __future__ import annotations

import hashlib
import json
import logging
from collections.abc import Collection
from datetime import timedelta
from typing import NamedTuple

from django.utils import timezone

from . import map_pace, maps, old_answers
from .schemas import GeocodingResult, Located, ReverseGeocodingResult
from .street_names import names_the_street
from .validation import haversine_km, with_verdict

logger = logging.getLogger(__name__)

SUSPECT_AGAIN = timedelta(days=30)
MISS_AGAIN = (timedelta(days=30), timedelta(days=90))
FAILED_AGAIN = (timedelta(hours=1), timedelta(hours=1), timedelta(days=1))
#: `used_at` is good to the day: reading an answer is no reason to write each time.
USED_AT_LEAST_EVERY = timedelta(days=1)
#: Two pieces of one street lie nearer to each other than this; two streets of one name in a province mostly do not.
SAME_STREET_KM = 5
#: What `check` says where the address names nothing narrower than a province, an island or a country.
_NO_TOWN = ("in_province", "on_island", "in_country")
_NAMESAKES = "namesakes"  # in MapAnswer.answer: how many other streets of the name there are

ADDRESS, ANYWHERE, POINT = "address", "anywhere", "point"  # MapAnswer.Kind


class Question(NamedTuple):
    kind: str
    text: str
    country: str = ""  # ISO code, or empty

    @property
    def key(self) -> str:
        said = json.dumps([self.kind, self.text.casefold(), self.country], ensure_ascii=False, separators=(",", ":"))
        return hashlib.sha256(said.encode("utf-8", "surrogatepass")).hexdigest()


def address_question(address: str, country: str = "") -> Question:
    return Question(ADDRESS, _clean(address), country)


def point_question(latitude: float, longitude: float) -> Question:
    return Question(POINT, f"{latitude:.6f},{longitude:.6f}")


def _clean(text: str) -> str:
    return " ".join(text.replace("\x00", " ").split())  # PostgreSQL stores no NUL


def remembered(questions: Collection[Question]) -> dict[str, object]:
    """The rows by the key of the question."""
    from ..models import MapAnswer

    rows = MapAnswer.objects.in_bulk({question.key for question in questions}, field_name="key") if questions else {}
    now = timezone.now()
    if stale := [row.pk for row in rows.values() if row.used_at < now - USED_AT_LEAST_EVERY]:
        MapAnswer.objects.filter(pk__in=stale).update(used_at=now)
    return rows


def is_unsure(row) -> bool:
    """An answer from before the other streets of its name were counted, where that matters."""
    return row.status == "found" and row.kind != POINT and row.reason in _NO_TOWN and row.precision in (maps.STREET, maps.BUILDING) and _NAMESAKES not in row.answer


def is_open(row) -> bool:
    """Whether the map may be asked: never asked, not yet by all maps, or its time has come again."""
    return row is None or is_unsure(row) or row.status == "asking" or (row.ask_at is not None and row.ask_at <= timezone.now())


def ask_again_now(questions: Collection[Question]) -> None:
    from ..models import MapAnswer

    MapAnswer.objects.filter(key__in={question.key for question in questions}).update(ask_at=timezone.now())


def ask_one_map(question: Question, *, job: bool, until: float) -> GeocodingResult | ReverseGeocodingResult | None:
    """
    Puts an open question to the next map that has not been asked, one request at most, and keeps the outcome.

    Gives the point only when it has come just now; all the rest is in the row. Raises NoTurn when nothing could be asked.
    """
    row = remembered([question]).get(question.key)
    if row is None and (old := old_answers.find(question)):
        _keep_found(question, *old)
        return None
    if map_pace.why_off(job):
        raise map_pace.NoTurn("off")
    missed = _missed(row)
    waiting = [one for one in map_pace.the_maps() if one.host not in missed]
    if not waiting:  # the configuration has lost a map meanwhile
        _keep_miss(question)
        return None
    one = waiting[0]

    def still_needed() -> bool:
        now_there = remembered([question]).get(question.key)
        return is_open(now_there) and _missed(now_there) == missed

    try:
        point = map_pace.ask(one, lambda timeout: _send(one, question, timeout), job=job, until=until, still_needed=still_needed)
    except map_pace.NotNeeded:
        return None
    except maps.MapFailed as failed:
        logger.warning("Geo: %s gave no answer (%s)", one.host, failed)
        _keep_failure(question)
        return None
    if point is None or not _is_usable(point):
        _keep_miss(question, None if len(waiting) == 1 else [*missed, one.host])
        return None if point is None else _result(one.source, question, point)
    result = _result(one.source, question, point)
    _keep_found(question, result, point.precision, _other_streets(point))
    return result


def _other_streets(point: maps.MapPoint) -> int:
    return sum(haversine_km(point.latitude, point.longitude, *other) > SAME_STREET_KM for other in point.namesakes)


def _missed(row) -> list[str]:
    return row.missed_by if row is not None and row.status in ("asking", "failed") else []


def _send(one, question: Question, timeout: float) -> maps.MapPoint | None:
    if question.kind == POINT:
        return maps.reverse(one, *map(float, question.text.split(",")), timeout)
    return maps.search(one, question.text, question.country, question.kind == ADDRESS, timeout)


def _is_usable(point: maps.MapPoint) -> bool:
    from .points import _point

    return not isinstance(_point(point.latitude, point.longitude), str)


def _result(source: str, question: Question, point: maps.MapPoint) -> GeocodingResult | ReverseGeocodingResult:
    if question.kind == POINT:
        return ReverseGeocodingResult(display_name=point.display_name, address=point.address, source=source)
    result = GeocodingResult(
        latitude=point.latitude, longitude=point.longitude, display_name=point.display_name or question.text, address=point.address, source=source,
    )
    # Asked without the country on purpose, so another one in the answer is no fault; `check` says whether the point fits.
    return with_verdict(result, question.country or None, question.text) if question.kind == ADDRESS else result


def _keep_found(question: Question, result: GeocodingResult | ReverseGeocodingResult, precision: str, namesakes: int | None = None) -> None:
    told = {"source": result.source, "answer": result.model_dump(exclude={"source"}, exclude_computed_fields=True)}
    is_suspect = False
    if question.kind != POINT:
        told |= {"precision": _worth(question, result, precision), **_checked(question, result)}
        if namesakes is not None:  # not said by an answer that was kept elsewhere: the map is asked once more where it matters
            told["answer"][_NAMESAKES] = namesakes
        if namesakes and told["precision"] != maps.PLACE and told["reason"] in _NO_TOWN:
            told |= {"verdict": "unknown", "reason": "one_of_many_streets", "km": None}
        is_suspect = result.is_suspect or told["verdict"] == "far"
    _keep(question, status="found", ask_at=timezone.now() + SUSPECT_AGAIN if is_suspect else None, misses=0, failures=0, missed_by=[], **told)


def _worth(question: Question, result: GeocodingResult, precision: str) -> str:
    """A street that the address does not name is worth no more than the place around it."""
    if precision == maps.PLACE:
        return precision
    road = result.address.street or (result.display_name.split(",")[0] if precision == maps.STREET else "")
    try:
        return precision if names_the_street(question.text, question.country, road) else maps.PLACE
    except Exception:  # noqa: BLE001 - as below; in doubt the wider word
        logger.warning("Geo: the street in the answer of the map could not be compared", exc_info=True)
        return maps.PLACE


def _checked(question: Question, result: GeocodingResult) -> dict:
    from .points import check

    try:
        found = check(result.latitude, result.longitude, question.text, question.country or None)
    except Exception:  # noqa: BLE001 - an answer that is not kept would be asked for again and again
        logger.warning("Geo: the answer of the map could not be checked", exc_info=True)
        return {"verdict": "unknown", "reason": "", "km": None}
    return {"verdict": found.verdict, "reason": found.reason, "km": found.km}


_NOTHING = {"source": "", "precision": "", "verdict": "", "reason": "", "km": None, "answer": {}}


def _keep_miss(question: Question, missed_by: list[str] | None = None) -> None:
    if missed_by:
        _keep(question, status="asking", ask_at=None, missed_by=missed_by, failures=0, **_NOTHING)
        return
    row = remembered([question]).get(question.key)
    misses = (row.misses if row else 0) + 1
    again = timezone.now() + MISS_AGAIN[misses - 1] if misses <= len(MISS_AGAIN) else None
    _keep(question, status="not_found", ask_at=again, misses=min(misses, 100), failures=0, missed_by=[], **_NOTHING)


def _keep_failure(question: Question) -> None:
    """What was known stays known; only the time moves."""
    row = remembered([question]).get(question.key)
    failures = (row.failures if row else 0) + 1
    changes = {"failures": min(failures, 100), "ask_at": timezone.now() + FAILED_AGAIN[min(failures, len(FAILED_AGAIN)) - 1]}
    if row is None or row.status not in ("found", "not_found"):
        changes |= {"status": "failed", **_NOTHING}  # `missed_by` stays: those maps have answered
    _keep(question, **changes)


def _keep(question: Question, **changes) -> None:
    from ..models import MapAnswer

    now = timezone.now()
    changes |= {"asked_at": now, "used_at": now}
    MapAnswer.objects.update_or_create(key=question.key, defaults=changes, create_defaults={**changes, "kind": question.kind, "text": question.text, "country": question.country})


def located(row) -> Located:
    """A row that was found, as `locate` tells it."""
    said = row.answer
    return Located(
        status="found", latitude=said["latitude"], longitude=said["longitude"], precision=row.precision, source=row.source,
        display_name=said["display_name"], verdict=row.verdict or None, reason=row.reason or None, km=row.km,
    )


__all__ = [
    "ADDRESS", "ANYWHERE", "POINT", "Question", "address_question", "ask_again_now", "ask_one_map", "is_open", "is_unsure", "located", "point_question", "remembered",
]
