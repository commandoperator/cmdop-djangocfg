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
#: Nobody tells us how long an island is: what lies so near to its middle can be on it, what lies farther off is on another one.
ISLAND_KM = 100
#: A circle that a project has drawn ends sharper than the place does: what lies so little outside its rim still counts as in it.
RIM_KM = 5
#: Among namesakes a place with so many people, and so many times the people of each other one, is the one that is meant. A city counts as one.
LARGE = 1_000
TIMES_LARGER = 10
#: Enough for a person to choose from.
MAX_CANDIDATES = 5

_TOWNS = ("town", "village", "area")
_WATERS = ("beach", "bay")
#: Shorter parts are house numbers and abbreviations.
_MIN_LETTERS = 3
#: "Bonaire, Sint Eustatius and Saba": the name of a country can hold commas itself.
_COUNTRY_PARTS = 3
_SAINT = ("st", "saint")
_BETWEEN_TWO_NAMES = re.compile(r"\s+(?:or|and|o|y|ou|et)\s+|\s*[/&]\s*", re.IGNORECASE)


#: "23000 Punta Cana", "D-10115 Berlin", "PT-8000 Faro"; "Punta Cana 23000", "Springfield 62701-1234".
_POSTCODE_BEFORE = re.compile(r"^(?:[A-Z]{1,3}-)?\d{4,6}(?:-\d{3,4})?\s+(?=\D{3})")
_POSTCODE_BEHIND = re.compile(r"(?<=\D{3})\s+\d{5,6}(?:-\d{4})?$")


def _without_postcodes(address: str) -> str:
    """The names of towns beside their postcodes. What stands first is a street, and "1600 Georgia" there is a house number."""
    texts = [_POSTCODE_BEHIND.sub("", text.strip()) for text in address.split(",")]
    cut = ",".join([texts[0], *(_POSTCODE_BEFORE.sub("", text) for text in texts[1:])])
    return address if cut == ",".join(text.strip() for text in address.split(",")) else cut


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
    #: "Long Beach, Puntarenas": the beach when the province is meant.
    beach: Resolution | None = None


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
    """`resolve` for many (address, country) at once, in their order, with four queries at most.

    Two more where the project names a source of places, and two for places of its own; those are mostly kept in the process.
    """
    rows = list(rows)
    if not rows:
        return []
    return [_few_candidates(named.found) for named in read_many(rows, TableNames())]


class Named(NamedTuple):
    """An address as it was read, for who measures a point against it (`points.py`)."""

    reading: _Reading
    found: Resolution  # with all its candidates


def read_many(rows: Sequence[tuple[str, str | None]], names: TableNames) -> list[Named]:
    """`resolve_many`, and what it was read from. `names` then holds the towns that `places_meant` and `wider_places` ask for."""
    written = [_read(address, country, names) for address, country in rows]
    # Read anew without the postcodes, where there are any. Both readings are asked for at once, so that they cost no queries of their own.
    bare = {at: _read(text, country, names) for at, (address, country) in enumerate(rows) if (text := _without_postcodes(address or "")) != address}
    readings = [*written, *bare.values()]
    wanted = {name for reading in readings for part in reading.parts for name in (part.name, *_two_names(part)) if len(name) >= _MIN_LETTERS}
    countries = [reading.country_ids() for reading in readings if reading.parts]
    names.load_towns(wanted, None if None in countries else set().union(*countries))
    answers = [_answer(reading, names) for reading in readings]
    names.load_extents({province.id for answer in answers if isinstance(answer, _TownOrProvince) for province in answer.provinces})
    named = [
        Named(reading, _settle(answer, reading, names) if isinstance(answer, _TownOrProvince) else answer)
        for reading, answer in zip(readings, answers)
    ]
    found = named[: len(written)]
    for at, second in zip(bare, named[len(written) :]):
        if _is_narrower(second.found, found[at].found):
            found[at] = second
    return found


def _is_narrower(without: Resolution, written: Resolution) -> bool:
    """A name read only because its postcode was cut off counts where the address as it stands names no place, or a province alone.

    "Strawberry Hill, St. Croix 00820, Strawberry Hill, St. Croix": the village that stands there without a number goes before the island.
    """
    if written.status == "none":
        return without.status != "none"
    is_province = written.place is not None and written.place.kind == "province"
    return is_province and without.place is not None and without.place.kind != "province"


def _few_candidates(found: Resolution) -> Resolution:
    return found.model_copy(update={"candidates": found.candidates[:MAX_CANDIDATES]}) if len(found.candidates) > MAX_CANDIDATES else found


def places_meant(named: Named, names: TableNames) -> list[PlaceDTO]:
    """Every place that the answer can be, the answer itself first; the country, where the address names nothing else."""
    reading, found = named
    if found.status == "none":
        return [*reading.or_provinces, reading.country] if reading.country else []
    part = reading.parts[_part_that_answers(named)]
    if found.reason == "several_names":
        return [place for places in _known_of_two(part, reading, names) for place in places]
    # "Eleuthera" is the village, and the long island around it as well.
    return _with_their_island([*([found.place] if found.place else ()), *found.candidates], part, names)


def wider_places(named: Named, names: TableNames) -> list[PlaceDTO]:
    """The towns, islands and provinces that the address names beside its answer. What stands before the answer is narrower and was refused."""
    reading, found = named
    if found.status == "none":
        return []
    provinces, at = _named_provinces(reading, names), _part_that_answers(named)
    wider = [*provinces[at], *reading.or_provinces]
    if found.place:  # "Gold Coast, Sandy Bay" is Sandy Bay
        wider += [one for before in range(at) for one in _own_places(before, reading, provinces, names) if _holds(one, found.place)]
    for after in range(at + 1, len(reading.parts)):
        part = reading.parts[after]
        wider += [*provinces[after], *_with_their_island(_towns(after, reading, provinces, names), part, names)]
        wider += [place for places in _known_of_two(part, reading, names) for place in places]
        if _names_a_division(part, reading, names):
            wider += _provinces_of_a_division(part, reading, names)
    return wider


def _part_that_answers(named: Named) -> int:
    return [part.text for part in named.reading.parts].index(named.found.part)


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
            return country, _elsewhere(names.provinces_named(name), country)
    if parts and parts[-1].is_code and (country := names.country_coded(parts[-1].text)):
        return country, _elsewhere(names.provinces_coded(parts[-1].text), country)
    return None, ()


def _elsewhere(provinces: Iterable[PlaceDTO], country: PlaceDTO) -> list[PlaceDTO]:
    """The country's name is no province of its own, though a source may call one so ("Trinidad and Tobago" for Tobago)."""
    return [province for province in provinces if _country_of(province) != country.id]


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


def _of_a_saint(name: str, reading: _Reading, names: TableNames) -> Sequence[PlaceDTO]:
    """ "St. Mary's" for the parish Saint Mary, unless a town of this country is called so: St. John's is the town, Saint John the parish around it."""
    first, _, rest = name.partition(" ")
    if first not in _SAINT or not rest.endswith("s") or _covered_towns(name, reading, names):
        return ()
    return next((found for word in _SAINT if (found := names.provinces_named(f"{word} {rest[:-1]}"))), ())


# --- Answering ---------------------------------------------------------------


def _answer(reading: _Reading, names: TableNames) -> Resolution | _TownOrProvince:
    if reading.unknown_country:
        return Resolution(status="none", reason="unknown_country")
    provinces = _named_provinces(reading, names)
    beach, namesakes = _beach(reading, provinces, names), None
    for at, part in enumerate(reading.parts):
        towns = _towns(at, reading, provinces, names)
        if district := _district(at, towns, reading, provinces, names):
            return _exact(district, part, "named", reading, names)
        if towns and names.is_own(towns[0]):
            if _is_one_place(towns):
                place, named_by = _narrower_inside(towns[0], at, reading, provinces, names)
                return _exact(place, named_by, "named", reading, names)
            namesakes = namesakes or _one_of_several(towns, part, "namesakes_far_apart", reading)
            continue
        if not towns:
            if len(both := _known_of_two(part, reading, names)) > 1:
                first = _first_of_neighbours(both)
                if not first:
                    return _one_of_several([rows[0] for rows in both], part, "several_names", reading)
                if near := _near_what_is_wider(at, first, reading, provinces, names):
                    return _exact(near[0], part, "named", reading, names)
            continue
        abroad = {_country_of(place) for place in provinces[at]} - {_country_of(town) for town in towns}
        if not abroad and _may_mean_the_province(at, towns, provinces):
            return namesakes or _TownOrProvince(part, towns, provinces[at], beach if beach and beach.place else None)
        if not abroad and _is_one_place(towns):
            return _exact(towns[0], part, "named", reading, names)
        namesakes = namesakes or _one_of_several([*provinces[at], *towns], part, "namesakes_far_apart", reading)
    if beach and beach.place:
        return beach  # a home is said to be at a beach, but the town or the island it names is the better answer
    return namesakes or beach or _province_only(reading, provinces, names)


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
    if doubt.beach:
        return doubt.beach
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
    for at, part in enumerate(reading.parts):
        around = _provinces_of_a_division(part, reading, names) if _is_only_a_division(at, reading, provinces, names) else []
        if len(around) > 1:
            return _one_of_several(around, part, "namesakes_far_apart", reading)
        if around:
            found = _exact(around[0], part, "province_only", reading, names)
            # The division is what told us the province, and is itself not understood.
            return found.model_copy(update={"rest": tuple(other.text for other in reading.parts if other is part or other.text in found.rest)})
    reason = "country_only" if reading.country_in_address else "nothing_named"
    return Resolution(status="none", reason=reason, rest=tuple(part.text for part in reading.parts))


def _named_provinces(reading: _Reading, names: TableNames) -> list[list[PlaceDTO]]:
    """The provinces that each part names."""
    return [_provinces(part, at == len(reading.parts) - 1, reading, names) for at, part in enumerate(reading.parts)]


def _provinces(part: _Part, is_last: bool, reading: _Reading, names: TableNames) -> list[PlaceDTO]:
    found = names.provinces_named(part.name) or _of_a_saint(part.name, reading, names) or (names.provinces_coded(part.text) if is_last and part.is_code else ())
    return [province for province in found if reading.covers(province)]


def _covered_towns(name: str, reading: _Reading, names: TableNames) -> list[PlaceDTO]:
    return _covered(names.towns_named(name), reading)


def _covered(places: Iterable[PlaceDTO], reading: _Reading) -> list[PlaceDTO]:
    """Those of the country itself; the provinces elsewhere that are called like it ("Atlanta, Georgia") are asked when it has none."""
    places = [place for place in places if reading.covers(place)]
    return [place for place in places if reading.country and _lies_in(place, [reading.country])] or places


def _own_places(at: int, reading: _Reading, provinces: Sequence[Sequence[PlaceDTO]], names: TableNames) -> list[PlaceDTO]:
    """The project's own places that part `at` can mean, within what the other parts name. Where there is one, no other row of its name counts,
    be it a city or a province. No districts: those answer with their town only."""
    name = reading.parts[at].name
    own = _covered([one for one in (*names.towns_named(name), *names.waters_named(name)) if names.is_own(one)], reading)
    if not own:
        return own
    # "Vell, Vell": the second one is no province to look in, but the place again.
    own = _in_the_provinces(own, [(part, named) for part, named in zip(reading.parts, provinces) if named and part.name != name], reading, names)
    own = _near_what_is_wider(at, own, reading, provinces, names)
    narrowest = min(own, key=_width, default=None)
    return [narrowest] if narrowest and all(_holds(one, narrowest) for one in own) else own


def _narrower_inside(place: PlaceDTO, at: int, reading: _Reading, provinces: Sequence[Sequence[PlaceDTO]], names: TableNames) -> tuple[PlaceDTO, _Part]:
    """Of own places in each other the narrowest that the address names, in whatever order: "Gold Coast, Sandy Bay" is Sandy Bay."""
    named_by = reading.parts[at]
    for after in range(at + 1, len(reading.parts)):
        inside = [one for one in _own_places(after, reading, provinces, names) if one.kind not in _WATERS and _width(one) < _width(place) and _holds(place, one)]
        if len(inside) == 1:
            place, named_by = inside[0], reading.parts[after]
    return place, named_by


def _towns(at: int, reading: _Reading, provinces: Sequence[Sequence[PlaceDTO]], names: TableNames) -> list[PlaceDTO]:
    """The towns that part `at` can mean, within the provinces that the other parts name."""
    if own := _own_places(at, reading, provinces, names):
        return [one for one in own if one.kind not in _WATERS]
    towns = [town for town in _covered_towns(reading.parts[at].name, reading, names) if not names.is_own(town)]
    if _is_only_a_division(at, reading, provinces, names):
        towns = [town for town in towns if _lies_in(town, names.divisions_named(reading.parts[at].name))]  # its seat, if we know it
    towns = _in_the_provinces(towns, _other_provinces(at, reading, provinces), reading, names)
    if provinces[at]:
        # St. Croix the island is St. Croix the province; and only a town is meant by a name that is the province's too, no hotel.
        towns = [town for town in towns if town.kind in _TOWNS]
    towns = _near_what_is_wider(at, _of_its_own_province(towns, provinces[at], names), reading, provinces, names)
    return _the_large_one(towns, names)


def _other_provinces(at: int, reading: _Reading, provinces: Sequence[Sequence[PlaceDTO]]) -> list[tuple[_Part, Sequence[PlaceDTO]]]:
    return [(part, named) for i, (part, named) in enumerate(zip(reading.parts, provinces)) if i != at and named]


def _in_the_provinces(places: list[PlaceDTO], others: Sequence[tuple[_Part, Sequence[PlaceDTO]]], reading: _Reading, names: TableNames) -> list[PlaceDTO]:
    if not (places and others):
        return places
    inside = [place for place in places if _lies_in(place, [province for _, named in others for province in named])]
    return inside or _around_a_neighbour_town(places, others, reading, names)


def _near_what_is_wider(
    at: int, places: list[PlaceDTO], reading: _Reading, provinces: Sequence[Sequence[PlaceDTO]], names: TableNames,
) -> list[PlaceDTO]:
    """A town or an island that is named after a place bounds the search too: "Old Mill, Lindow" is no Old Mill at the other end of the country.

    An island is never refused for a town: people write the capital after it ("Acklins, Nassau"). An own place bounds by its circle.
    """
    if not places:
        return places
    for after in {part.name: after for after, part in enumerate(reading.parts) if after > at}.values():
        part, named = reading.parts[after], provinces[after]
        if named or _names_a_division(part, reading, names):
            continue  # too wide to measure from its middle, or from the town of its name
        wider = [one for one in _covered_towns(part.name, reading, names) if one.kind in (*_TOWNS, "island", "resort")]
        own = _in_the_provinces([one for one in wider if names.is_own(one)], _other_provinces(after, reading, provinces), reading, names)
        wider = own or _the_large_one([one for one in wider if not names.is_own(one)], names)
        if wider:
            wider = _with_their_island(wider, part, names)
            near = [
                place for place in places
                if any(_lies_in(place, [one]) or _km(place, one) <= _reach(one, ISLAND_KM if names.is_island(one) else TOWN_AND_AROUND_KM) + _width(place) for one in wider)
            ]
            is_after_a_town = not any(names.is_island(one) for one in wider)
            places = near or [place for place in places if is_after_a_town and names.is_island(place)]
    return places


def _with_their_island(places: list[PlaceDTO], part: _Part, names: TableNames) -> list[PlaceDTO]:
    """Eleuthera is a village in the middle of the island Eleuthera: who names it after a bay means the island.
    An own place is what the project says, and not the island of a source."""
    towns = [place for place in places if place.kind != "province" and not names.is_own(place)]
    return [*places, *(one for one in names.islands_named(part.name) if any(_km(one, other) <= ISLAND_KM for other in towns))]


def _names_a_division(part: _Part, reading: _Reading, names: TableNames) -> bool:
    """A regency or a canton, and neither a city nor a town: a village of that name is hardly ever meant."""
    if not any(reading.covers(division) for division in names.divisions_named(part.name)):
        return False
    return not any(town.table == "city" or town.kind == "town" or names.is_own(town) for town in _covered_towns(part.name, reading, names))


def _provinces_of_a_division(part: _Part, reading: _Reading, names: TableNames) -> list[PlaceDTO]:
    """Those that the divisions of this name lie in, each once; the address need not name them."""
    around = [division.parents[0] for division in names.divisions_named(part.name) if reading.covers(division)]
    return list({province.id: province for province in around if province.kind == "province"}.values())


def _is_only_a_division(at: int, reading: _Reading, provinces: Sequence[Sequence[PlaceDTO]], names: TableNames) -> bool:
    """ "Badung, Bali" is somewhere in the regency, so the province answers, or the seat of the regency. A doubled name is the village and its regency; where nobody knows a province the village is all we have."""
    part = reading.parts[at]
    is_doubled = sum(other.name == part.name for other in reading.parts) > 1
    has_province = any(named for i, named in enumerate(provinces) if i != at) or _provinces_of_a_division(part, reading, names)
    return bool(has_province) and not provinces[at] and not is_doubled and _names_a_division(part, reading, names)


def _is_a_hamlet(place: PlaceDTO, names: TableNames) -> bool:
    return place.kind == "village" and names.people(place) < LARGE


def _the_large_one(places: list[PlaceDTO], names: TableNames) -> list[PlaceDTO]:
    """Of namesakes far apart the one that everybody means, if there is one: a city or a large place, when all the others are hamlets."""
    if _is_one_place(places):
        return places
    for place in places:
        people = max(names.people(place), LARGE if place.table == "city" else 0)
        if people < LARGE:
            continue
        others = [other for other in places if _km(place, other) > _same_place_km(place, other)]
        if all(other.table != "city" and names.people(other) * TIMES_LARGER <= people for other in others):
            return [place]
    return places


def _beach(reading: _Reading, provinces: Sequence[Sequence[PlaceDTO]], names: TableNames) -> Resolution | None:
    """The first beach or bay that the address names, within the provinces and islands that it names."""
    several = None
    for at, part in enumerate(reading.parts):
        beaches = _beaches(at, reading, provinces, names)
        if beaches and _is_one_place(beaches):
            return _exact(beaches[0], part, "named", reading, names)
        if beaches:
            several = several or _one_of_several(beaches, part, "namesakes_far_apart", reading)
    return several


def _beaches(at: int, reading: _Reading, provinces: Sequence[Sequence[PlaceDTO]], names: TableNames) -> list[PlaceDTO]:
    if own := _own_places(at, reading, provinces, names):
        return [one for one in own if one.kind in _WATERS]
    beaches = [] if provinces[at] else [beach for beach in names.waters_named(reading.parts[at].name) if reading.covers(beach) and not names.is_own(beach)]
    beaches = _in_the_provinces(beaches, _other_provinces(at, reading, provinces), reading, names)
    return _near_what_is_wider(at, beaches, reading, provinces, names)


def _district(at: int, towns: Sequence[PlaceDTO], reading: _Reading, provinces: Sequence[Sequence[PlaceDTO]], names: TableNames) -> PlaceDTO | None:
    """ "Centro" is in every town, so a district answers only when its town is named after it, and then lies in that town."""
    if towns and names.is_own(towns[0]):
        return None
    districts = [district for district in names.districts_named(reading.parts[at].name) if reading.covers(district)]
    for after in range(at + 1, len(reading.parts)) if districts else ():
        its_towns = [town for town in _towns(after, reading, provinces, names) if town.kind in _TOWNS]
        if not its_towns or not _is_one_place(its_towns):
            continue
        town = its_towns[0]
        near = [district for district in districts if _km(district, town) <= _reach(town, TOWN_AND_AROUND_KM)]
        own = [district for district in near if names.is_own(district)]
        near = own or near
        if not own and towns and _is_one_place(towns) and _km(towns[0], town) <= TOWN_AND_AROUND_KM:
            return None  # the part names a village there as well, and nothing else
        if near and _is_one_place(near):
            return near[0].model_copy(update={"parents": (town, *town.parents)})
    return None


def _around_a_neighbour_town(towns, others, reading: _Reading, names: TableNames) -> list[PlaceDTO]:
    """The province's name can be meant as the town of that name in the province next to it: then what lies around that town counts too."""
    centres = []
    for part, named in others:
        called_so = _of_its_own_province(_covered_towns(part.name, reading, names), named, names)
        centres += [town for town in called_so if not _lies_in(town, named)]
    return [town for town in towns if any(_km(town, centre) <= NEIGHBOUR_KM for centre in centres)]


def _of_its_own_province(towns: list[PlaceDTO], named_so: Sequence[PlaceDTO], names: TableNames) -> list[PlaceDTO]:
    """Where a province has the name too: the towns in it ("Puerto Plata"), else those next to it ("Santo Domingo"), never a village far off
    and never a hamlet: "La Altagracia" is the province, though a hamlet in it is called so."""
    kept = [town for town in towns if _country_of(town) not in {_country_of(province) for province in named_so}]
    for country in {_country_of(province) for province in named_so}:
        ours = [town for town in towns if _country_of(town) == country and not _is_a_hamlet(town, names)]
        kept += [town for town in ours if _lies_in(town, named_so)] or [
            town for town in ours if any(_km(town, province) <= NEIGHBOUR_KM for province in named_so)
        ]
    return sorted(kept, key=names.first)


def _known_of_two(part: _Part, reading: _Reading, names: TableNames) -> list[list[PlaceDTO]]:
    """The places of each name of the part that we know."""
    rows = [
        _covered_towns(name, reading, names) or [place for place in names.provinces_named(name) if reading.covers(place)]
        for name in _two_names(part)
    ]
    return [places for places in rows if places]


def _first_of_neighbours(names_rows: Sequence[Sequence[PlaceDTO]]) -> list[PlaceDTO]:
    """ "Savannah / Lower Valley": two names for one spot. The first one, where a place of each other name is next to it."""
    first, *others = names_rows
    near = [place for place in first if place.kind != "province" and all(any(_km(place, other) <= SAME_PLACE_KM for other in rows) for rows in others)]
    return near if _is_one_place(near) else []


def _exact(
    place: PlaceDTO, part: _Part, reason: str, reading: _Reading, names: TableNames, towns_called_so: Sequence[PlaceDTO] = (),
) -> Resolution:
    name, around = plain_name(place.name), {without_the(plain_name(wider.name)) for wider in place.parents}

    def is_told(other: _Part) -> bool:
        if other.name == name or without_the(other.name) in around or any(names.is_spelling(other.name, one) for one in (place, *place.parents)):
            return True
        return other.is_code and _lies_in(place, names.provinces_coded(other.text))

    rest = tuple(other.text for other in reading.parts if other is not part and not is_told(other))
    return Resolution(status="exact", place=place, candidates=tuple(towns_called_so), part=part.text, reason=reason, rest=rest)


def _one_of_several(places: Sequence[PlaceDTO], part: _Part, reason: str, reading: _Reading) -> Resolution:
    rest = tuple(other.text for other in reading.parts if other is not part)
    return Resolution(status="one_of_several", candidates=tuple(places), part=part.text, reason=reason, rest=rest)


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


def _width(place: PlaceDTO) -> float:
    return place.radius_km or 0


def _reach(place: PlaceDTO, otherwise: float) -> float:
    """How far from its middle a place still counts as there: by its circle, where it has one."""
    return otherwise if place.radius_km is None else place.radius_km + RIM_KM


def _holds(wide: PlaceDTO, place: PlaceDTO) -> bool:
    return _lies_in(place, [wide]) or _km(wide, place) <= _width(wide)


def _is_one_place(places: Sequence[PlaceDTO]) -> bool:
    return all(_km(one, other) <= _same_place_km(one, other) for one, other in combinations(places, 2))


def _same_place_km(one: PlaceDTO, other: PlaceDTO) -> int:
    in_one_province = _lies_in(one, [wider for wider in other.parents if wider.kind == "province"])
    return TOWN_AND_AROUND_KM if in_one_province else SAME_PLACE_KM


__all__ = ["resolve", "resolve_many"]
