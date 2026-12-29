"""
Which of our provinces the divisions of GeoNames are.

GeoNames cuts some countries otherwise than our table does, so a province of its is never put in the place of one of ours:
1. it is the one of ours that has its name, by any spelling;
2. else each of its places lies in the province of our nearest town;
3. else, when no town of ours is near any of its places, it is a province that our table lacks, and becomes a row.
The third is decided once for the whole division, so that it never ends in both ways.
"""

from __future__ import annotations

import math
import re
from collections import Counter, defaultdict
from collections.abc import Collection, Iterable, Sequence
from dataclasses import dataclass, field
from typing import NamedTuple

from .database import plain_name, without_the
from .geonames import Admin1
from .validation import haversine_km

#: Our nearest town tells the province of a place up to here.
NEAR_KM = 30
#: A province that our table lacks gets this and its number in GeoNames as its id: far from the ids of our data.
NEW_STATE_ID = 1_000_000_000

_LETTER_CODE = re.compile(r"[A-Z0-9]{1,3}")
_SAINT = {"saint": "st", "sainte": "ste", "st": "saint", "ste": "sainte"}
_KIND_OF_DIVISION = re.compile(
    r" (?:island|islands|province|parish|regional corporation|corporation|district|region|department|state|governorate|county|municipality|territory|regency|canton)$|^kabupaten "
)
_CELL = 0.3  # degrees; more than NEAR_KM from south to north


class Town(NamedTuple):
    """A row of City."""

    id: int
    name: str
    state_id: int | None
    latitude: float
    longitude: float


def forms(name: str) -> set[str]:
    """The plain forms of one written name: "Saint Croix" is also "st croix"."""
    plain = plain_name(name)
    words = plain.split()
    return {form for form in (plain, " ".join(_SAINT.get(word, word) for word in words)) if form}


def spellings(name: str, others: Iterable[str]) -> dict[str, str]:
    """The plain form of each spelling and how it is written; the name itself first. No airport codes, links or single letters."""
    found: dict[str, str] = {}
    for written in (name, *others):
        is_a_name = written == name or (len(plain_name(written)) > 2 and not _LETTER_CODE.fullmatch(written) and "://" not in written)
        if is_a_name and len(written) <= 200:
            for form in sorted(forms(written), key=lambda form: form != plain_name(written)):
                if len(form) <= 200:
                    found.setdefault(form, written)
    return found


@dataclass
class Division:
    """What was decided about one admin1 of GeoNames; `--check` shows it."""

    admin1: Admin1
    other_names: tuple[str, ...] = ()
    point: tuple[float, float] | None = None
    state_id: int | None = None
    by: str = ""  # "name", "nearest towns", "new" or "nothing"
    places: Counter = field(default_factory=Counter)  # by state_id

    @property
    def names(self) -> tuple[str, ...]:
        return (self.admin1.name, self.admin1.ascii_name, *self.other_names)


def match_by_name(divisions: Collection[Division], states: dict[int, str]) -> None:
    """Rule 1. A full name goes before one without "Province", and that before the other spellings; what fits two rows fits none."""
    ways = (
        lambda division: _keys((division.admin1.name, division.admin1.ascii_name)),
        lambda division: _bare(_keys((division.admin1.name, division.admin1.ascii_name))),
        lambda division: _bare(_keys(spellings(division.admin1.name, division.other_names).values())),
    )
    own = {pk: _keys([name]) for pk, name in states.items()}
    for division in divisions:
        if (added := NEW_STATE_ID + division.admin1.id) in states:
            division.state_id, division.by = added, "name"
    for at, way in enumerate(ways):
        free = {pk: _bare(keys) if at else keys for pk, keys in own.items() if pk not in {division.state_id for division in divisions}}
        found = {}
        for division in divisions:
            if division.state_id is None:
                keys = way(division)
                found[division.admin1.code] = [pk for pk, names in free.items() if names & keys]
        claimed = Counter(pk for fitting in found.values() for pk in fitting)
        for division in divisions:
            fitting = found.get(division.admin1.code, ())
            if len(fitting) == 1 and claimed[fitting[0]] == 1:
                division.state_id, division.by = fitting[0], "name"


def _keys(names: Iterable[str]) -> set[str]:
    return {without_the(form) for name in names for form in forms(name)}


def _bare(keys: set[str]) -> set[str]:
    """Without the word for what it is: "diego martin regional corporation" is "diego martin"."""
    return {bare_name(key) for key in keys}


def bare_name(plain: str) -> str:
    return _KIND_OF_DIVISION.sub("", plain)


class TownsByPoint:
    """The nearest of our towns, without looking at all of them."""

    def __init__(self, towns: Sequence[Town]) -> None:
        self._cells: dict[tuple[int, int], list[Town]] = defaultdict(list)
        for town in towns:
            self._cells[self._cell(town.latitude, town.longitude)].append(town)

    @staticmethod
    def _cell(latitude: float, longitude: float) -> tuple[int, int]:
        return math.floor(latitude / _CELL), math.floor((longitude % 360) / _CELL)

    def near(self, latitude: float, longitude: float) -> list[Town]:
        """Within NEAR_KM, the nearest first."""
        row, column = self._cell(latitude, longitude)
        around = round(360 / _CELL)
        # A degree of longitude shrinks towards the poles, so more cells are looked at there.
        width = min(around // 2, math.ceil(1 / max(0.001, math.cos(math.radians(min(89.9, abs(latitude) + _CELL))))))
        columns = {(column + step) % around for step in range(-width, width + 1)}
        towns = (town for y in (row - 1, row, row + 1) for x in columns for town in self._cells.get((y, x), ()))
        distances = sorted((haversine_km(latitude, longitude, town.latitude, town.longitude), town.id, town) for town in towns)
        return [town for km, _, town in distances if km <= NEAR_KM]

    def state_near(self, latitude: float, longitude: float) -> int | None:
        return next((town.state_id for town in self.near(latitude, longitude) if town.state_id is not None), None)


__all__ = ["NEW_STATE_ID", "Division", "Town", "TownsByPoint", "bare_name", "forms", "match_by_name", "spellings"]
