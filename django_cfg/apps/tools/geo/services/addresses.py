"""
Which place an address names.

An address runs from narrow to wide, its parts split by commas. `resolve` gives the narrowest place that it names letter for letter (case,
accents and punctuation aside), and says so when it cannot tell: a likeness is never an answer, and neither is the country or its capital.
Where the names come from is the matter of `place_names.py`.
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Sequence
from itertools import combinations
from typing import NamedTuple

from .database import plain_name, without_the
from .place_names import TableNames
from .schemas import PlaceDTO, Resolution
from .validation import haversine_km

#: Several places of one name are one answer when all of them lie within this.
SAME_PLACE_KM = 10
#: Within one province, what lies so near to a town counts as that town: a second row of its name, and the whole province where it is no wider.
TOWN_AND_AROUND_KM = 30
#: A town outside the province of its name is meant by that name only so near to the middle of it ("Santo Domingo", but no Florida in
#: another state), and the villages meant to be around it lie as near to the town.
NEIGHBOUR_KM = 60
#: Enough for a person to choose from.
MAX_CANDIDATES = 5

#: Shorter parts are house numbers and abbreviations.
_MIN_LETTERS = 3
#: "Bonaire, Sint Eustatius and Saba": the name of a country can hold commas itself.
_COUNTRY_PARTS = 3
_BETWEEN_TWO_NAMES = re.compile(r"\s+(?:or|and|o|y|ou|et)\s+|\s*[/&]\s*", re.IGNORECASE)


class _Part(NamedTuple):
    text: str
    name: str  # the plain form

    @property
    def is_code(self) -> bool:
        return self.text.isupper() and 2 <= len(self.text) <= 3


class _TownOrProvince(NamedTuple):
    """ "Unknown village, Puntarenas": which of the two is meant depends on how wide the province is."""

    part: _Part
    towns: Sequence[PlaceDTO]
    provinces: Sequence[PlaceDTO]


class _Reading(NamedTuple):
    """An address without its country."""

    parts: Sequence[_Part]
    country: PlaceDTO | None = None
    country_in_address: bool = False
    #: "Atlanta, Georgia": provinces elsewhere that have the name of the country at the end.
    or_provinces: Sequence[PlaceDTO] = ()
    unknown_country: bool = False

    def covers(self, place: PlaceDTO) -> bool:
        return self.country is None or _lies_in(place, [self.country, *self.or_provinces])

    def country_ids(self) -> set[int] | None:
        return {_country_of(place) for place in (self.country, *self.or_provinces)} if self.country else None


def resolve(address: str, country: str | None = None) -> Resolution:
    """The narrowest place that `address` names. `country` is an ISO code or a name; it is believed against the address."""
    return resolve_many([(address, country)])[0]


def resolve_many(rows: Iterable[tuple[str, str | None]]) -> list[Resolution]:
    """`resolve` for many (address, country) at once, in their order, with four queries at most."""
    rows = list(rows)
    if not rows:
        return []
    names = TableNames()
    readings = [_read(address, country, names) for address, country in rows]
    wanted = {name for reading in readings for part in reading.parts for name in (part.name, *_two_names(part)) if len(name) >= _MIN_LETTERS}
    countries = [reading.country_ids() for reading in readings if reading.parts]
    names.load_towns(wanted, None if None in countries else set().union(*countries))
    answers = [_answer(reading, names) for reading in readings]
    names.load_extents({province.id for answer in answers if isinstance(answer, _TownOrProvince) for province in answer.provinces})
    return [
        _settle(answer, reading, names) if isinstance(answer, _TownOrProvince) else answer
        for reading, answer in zip(readings, answers)
    ]


# --- Reading -----------------------------------------------------------------


def _read(address: str, country: str | None, names: TableNames) -> _Reading:
    parts = [part for text in (address or "").split(",") if (part := _Part(text.strip(), plain_name(text))).name]
    if country and country.strip():
        stated = names.country(country)
        if stated is None:
            return _Reading((), unknown_country=True)
        rest = _without_country(parts, stated, names)
        return _Reading(rest, stated, len(rest) < len(parts))
    found, or_provinces = _country_at_the_end(parts, names)
    if found is None:
        return _Reading(parts)
    return _Reading(_without_country(parts, found, names), found, True, or_provinces)


def _country_at_the_end(parts: Sequence[_Part], names: TableNames) -> tuple[PlaceDTO | None, Sequence[PlaceDTO]]:
    for width in range(min(_COUNTRY_PARTS, len(parts)), 0, -1):
        name = " ".join(part.name for part in parts[-width:])
        if country := names.country_named(name):
            return country, names.provinces_named(name)
    if parts and parts[-1].is_code and (country := names.country_coded(parts[-1].text)):
        return country, names.provinces_coded(parts[-1].text)
    return None, ()


def _without_country(parts: Sequence[_Part], country: PlaceDTO, names: TableNames) -> list[_Part]:
    """The country's name is no place and no province, wherever it stands; its code counts only at the end."""
    kept, at = [], 0
    while at < len(parts):
        for width in range(_COUNTRY_PARTS, 0, -1):
            named = names.country_named(" ".join(part.name for part in parts[at:at + width]))
            if named and named.id == country.id:
                at += width
                break
        else:
            kept.append(parts[at])
            at += 1
    if kept and kept[-1] is parts[-1] and kept[-1].is_code:
        coded = names.country_coded(kept[-1].text)
        if coded and coded.id == country.id:
            kept.pop()
    return kept


def _two_names(part: _Part) -> list[str]:
    """The names in "Abaco or Eleuthera", none in a part that is one name."""
    pieces = [plain_name(piece) for piece in _BETWEEN_TWO_NAMES.split(part.text)]
    return pieces if len(pieces) > 1 else []


# --- Answering ---------------------------------------------------------------


def _answer(reading: _Reading, names: TableNames) -> Resolution | _TownOrProvince:
    if reading.unknown_country:
        return Resolution(status="none", reason="unknown_country")
    provinces = [_provinces(part, at == len(reading.parts) - 1, reading, names) for at, part in enumerate(reading.parts)]
    namesakes = None
    for at, part in enumerate(reading.parts):
        towns = _towns(at, reading, provinces, names)
        if not towns:
            if len(both := _known_of_two(part, reading, names)) > 1:
                return _one_of_several(both, part, "several_names", reading)
            continue
        abroad = {_country_of(place) for place in provinces[at]} - {_country_of(town) for town in towns}
        if not abroad and _may_mean_the_province(at, towns, provinces):
            return namesakes or _TownOrProvince(part, towns, provinces[at])
        if not abroad and _is_one_place(towns):
            return _exact(towns[0], part, "named", reading, names)
        namesakes = namesakes or _one_of_several([*provinces[at], *towns], part, "namesakes_far_apart", reading)
    return namesakes or _province_only(reading, provinces, names)


def _may_mean_the_province(at: int, towns: Sequence[PlaceDTO], provinces: Sequence[Sequence[PlaceDTO]]) -> bool:
    """ "Unknown village, Puntarenas" lies somewhere in the long province, not in the town of that name; "Puntarenas" alone is the town."""
    if not provinces[at] or all(provinces[:at]):
        return False
    if len({_country_of(town) for town in towns}) > 1 and not _is_one_place(towns):
        return False
    called_so = {province.id for province in provinces[at]}
    if any(province.id in called_so for named in provinces[at + 1:] for province in named):
        return False  # "San José, San José": the town, and its province after it
    others = [province for named in provinces for province in named if province.id not in called_so]
    return not any(_lies_in(town, others) for town in towns)  # "..., Santo Domingo, Distrito Nacional" is the town again


def _settle(doubt: _TownOrProvince, reading: _Reading, names: TableNames) -> Resolution:
    town = doubt.towns[0]
    around = [point for province in doubt.provinces for point in names.extent(province)]
    is_narrow = around and all(haversine_km(town.latitude, town.longitude, *point) <= TOWN_AND_AROUND_KM for point in around)
    if is_narrow and _is_one_place(doubt.towns):
        return _exact(town, doubt.part, "named", reading, names)
    if not _is_one_place(doubt.provinces):
        return _one_of_several([*doubt.towns, *doubt.provinces], doubt.part, "namesakes_far_apart", reading)
    return _exact(doubt.provinces[0], doubt.part, "province_only", reading, names, doubt.towns)


def _province_only(reading: _Reading, provinces: Sequence[Sequence[PlaceDTO]], names: TableNames) -> Resolution:
    for part, named in zip(reading.parts, provinces):
        if part.is_code and reading.country is None:
            continue  # two letters are a province in many countries: enough to bound a search, not to answer
        if named and _is_one_place(named):
            return _exact(named[0], part, "province_only", reading, names)
        if named:
            return _one_of_several(named, part, "namesakes_far_apart", reading)
    reason = "country_only" if reading.country_in_address else "nothing_named"
    return Resolution(status="none", reason=reason, rest=tuple(part.text for part in reading.parts))


def _provinces(part: _Part, is_last: bool, reading: _Reading, names: TableNames) -> list[PlaceDTO]:
    found = names.provinces_named(part.name) or (names.provinces_coded(part.text) if is_last and part.is_code else ())
    return [province for province in found if reading.covers(province)]


def _covered_towns(name: str, reading: _Reading, names: TableNames) -> list[PlaceDTO]:
    """Those of the country itself; the provinces elsewhere that are called like it ("Atlanta, Georgia") are asked when it has none."""
    towns = [town for town in names.towns_named(name) if reading.covers(town)]
    return [town for town in towns if reading.country and _lies_in(town, [reading.country])] or towns


def _towns(at: int, reading: _Reading, provinces: Sequence[Sequence[PlaceDTO]], names: TableNames) -> list[PlaceDTO]:
    """The towns that part `at` can mean, within the provinces that the other parts name."""
    towns = _covered_towns(reading.parts[at].name, reading, names)
    others = [(part, named) for i, (part, named) in enumerate(zip(reading.parts, provinces)) if i != at and named]
    if towns and others:
        bounds = [province for _, named in others for province in named]
        inside = [town for town in towns if _lies_in(town, bounds)]
        towns = inside or _around_a_neighbour_town(towns, others, reading, names)
    return _of_its_own_province(towns, provinces[at])


def _around_a_neighbour_town(towns, others, reading: _Reading, names: TableNames) -> list[PlaceDTO]:
    """The province's name can be meant as the town of that name in the province next to it: then what lies around that town counts too."""
    centres = []
    for part, named in others:
        called_so = _of_its_own_province(_covered_towns(part.name, reading, names), named)
        centres += [town for town in called_so if not _lies_in(town, named)]
    return [town for town in towns if any(_km(town, centre) <= NEIGHBOUR_KM for centre in centres)]


def _of_its_own_province(towns: list[PlaceDTO], named_so: Sequence[PlaceDTO]) -> list[PlaceDTO]:
    """Where a province has the name too: the towns in it ("Puerto Plata"), else those next to it ("Santo Domingo"), never a village far off."""
    kept = [town for town in towns if _country_of(town) not in {_country_of(province) for province in named_so}]
    for country in {_country_of(province) for province in named_so}:
        ours = [town for town in towns if _country_of(town) == country]
        kept += [town for town in ours if _lies_in(town, named_so)] or [
            town for town in ours if any(_km(town, province) <= NEIGHBOUR_KM for province in named_so)
        ]
    return sorted(kept, key=lambda town: town.id)


def _known_of_two(part: _Part, reading: _Reading, names: TableNames) -> list[PlaceDTO]:
    """One place for each name of the part that we know."""
    found = []
    for name in _two_names(part):
        places = _covered_towns(name, reading, names) or [place for place in names.provinces_named(name) if reading.covers(place)]
        found += places[:1]
    return found


def _exact(
    place: PlaceDTO, part: _Part, reason: str, reading: _Reading, names: TableNames, towns_called_so: Sequence[PlaceDTO] = (),
) -> Resolution:
    name, around = plain_name(place.name), {without_the(plain_name(wider.name)) for wider in place.parents}

    def is_told(other: _Part) -> bool:
        return other.name == name or without_the(other.name) in around or (other.is_code and _lies_in(place, names.provinces_coded(other.text)))

    rest = tuple(other.text for other in reading.parts if other is not part and not is_told(other))
    return Resolution(status="exact", place=place, candidates=tuple(towns_called_so[:MAX_CANDIDATES]), part=part.text, reason=reason, rest=rest)


def _one_of_several(places: Sequence[PlaceDTO], part: _Part, reason: str, reading: _Reading) -> Resolution:
    rest = tuple(other.text for other in reading.parts if other is not part)
    return Resolution(status="one_of_several", candidates=tuple(places[:MAX_CANDIDATES]), part=part.text, reason=reason, rest=rest)


# --- Places ------------------------------------------------------------------


def _country_of(place: PlaceDTO) -> int:
    return (place, *place.parents)[-1].id


def _lies_in(place: PlaceDTO, wider: Iterable[PlaceDTO]) -> bool:
    """`place` is one of `wider`, or inside one of them."""
    keys = {(one.table, one.id) for one in wider}
    return any((one.table, one.id) in keys for one in (place, *place.parents))


def _km(one: PlaceDTO, other: PlaceDTO) -> float:
    if None in (one.latitude, one.longitude, other.latitude, other.longitude):
        return float("inf")
    return haversine_km(one.latitude, one.longitude, other.latitude, other.longitude)


def _is_one_place(places: Sequence[PlaceDTO]) -> bool:
    return all(_km(one, other) <= _same_place_km(one, other) for one, other in combinations(places, 2))


def _same_place_km(one: PlaceDTO, other: PlaceDTO) -> int:
    in_one_province = one.parents and other.parents and one.parents[0].kind == "province" and _lies_in(one, other.parents[:1])
    return TOWN_AND_AROUND_KM if in_one_province else SAME_PLACE_KM


__all__ = ["resolve", "resolve_many"]
