"""
Where `resolve` looks names up; the reading of an address (`addresses.py`) knows nothing of the tables.

They are Country, State and City, and for a project that names a source of places also Place and PlaceName: more places, and other
spellings of all four. A place that is linked to a city is that city. The project's own places come beside them, from `own_rows.py`.
"""

from __future__ import annotations

import re
from collections import defaultdict
from collections.abc import Callable, Collection, Sequence

from django.db.models import Q
from django.db.models.functions import Lower

from django_cfg.core.state import get_current_config

from .database import plain_name, without_the
from .own_rows import NO_ROWS, OwnRow, own_rows
from .own_rows import SOURCE as OWN
from .schemas import PlaceDTO
from .validation import haversine_km
from .wide_names import wide_names

#: Up to so many names the database leaves out the towns that cannot be meant; past it all towns of the countries are read.
_FEW_NAMES = 500
#: A name the database cannot compare: it knows no accents, no punctuation and no doubled spaces.
_THE_WORD_ISLAND = re.compile(r"^isla | islands?$")
_NOT_SIMPLE = r"[^a-zA-Z0-9 ]|  |^ | $"


def _has_sources() -> bool:
    geo = getattr(get_current_config(), "geo", None)
    return bool(geo and geo.sources)


def _words_of_a_country(plain: str) -> list[str]:
    """Letters that stand alone are one abbreviation: "u s virgin islands"."""
    words = plain.split()
    letters = "".join(word for word in words if len(word) == 1)
    return sorted([*(word for word in words if len(word) > 1 and word not in ("the", "of")), *([letters] if letters else [])])


class _ByName:
    """Places by their plain name. `named` answers after `close`."""

    def __init__(self) -> None:
        self._added: dict[str, dict[tuple[str, int], PlaceDTO]] = defaultdict(dict)  # a place comes once for each spelling
        self._exactly: dict[str, list[PlaceDTO]] = {}
        self._with_the: dict[str, list[PlaceDTO]] = {}

    def add(self, plain: str, place: PlaceDTO) -> None:
        self._added[plain][place.table, place.id] = place

    def close(self, order: Callable[[PlaceDTO], tuple]) -> None:
        self._exactly = {name: sorted(places.values(), key=order) for name, places in self._added.items()}
        self._with_the = {bare: places for name, places in self._exactly.items() if (bare := without_the(name)) != name}

    def named(self, name: str) -> Sequence[PlaceDTO]:
        """"Valley" is The Valley only where nothing is called Valley."""
        return self._exactly.get(name) or self._with_the.get(name, ())


class TableNames:
    """
    The names of one call: countries and provinces at once, towns with `load_towns`, then `load_extents`, if at all.

    Four queries however many addresses, and two more, for spellings and for places, in a project that names a source. Those for countries,
    provinces and their spellings are only made when this process does not hold them (`wide_names.py`). So are the two for the project's own
    places, where it has some; without `with_own` everything answers as if it had none.
    """

    def __init__(self, with_own: bool = True) -> None:
        self.has_sources = _has_sources()
        self.own = own_rows() if with_own else NO_ROWS  # only to be read as well
        wide = self._wide = wide_names(self.has_sources)  # shared with other calls: only to be read
        self._countries, self._provinces = wide.countries, wide.provinces
        self._towns = _ByName()
        self._waters = _ByName()
        self._districts = _ByName()
        self._divisions = _ByName()
        self._people: dict[tuple[str, int], int] = {}
        self._islands: set[tuple[str, int]] = set()
        self._islands_named = _ByName()
        self._spelled: dict[str, set[tuple[str, int]]] = defaultdict(set)
        self._extents: dict[int, list[tuple[float, float]]] = {}
        self._own_islands = sorted((row for row in self.own.places.values() if row.kind == "island" and row.radius_km), key=lambda row: row.radius_km)

    def country(self, code_or_name: str) -> PlaceDTO | None:
        """The country a caller states."""
        return self._wide.country_codes.get(code_or_name.strip().upper()) or self.country_named(plain_name(code_or_name))

    def iso2(self, country_id: int) -> str | None:
        """None for a country that is switched off."""
        return self._wide.iso2.get(country_id)

    def country_named(self, name: str) -> PlaceDTO | None:
        return self._wide.country_names.get(without_the(name))

    def is_country_in_other_words(self, name: str, country: PlaceDTO) -> bool:
        """ "US Virgin Islands" for Virgin Islands (US): the words of one of its names in another order, "U.S." being one of them."""
        wanted = _words_of_a_country(name)
        return any(one.id == country.id and _words_of_a_country(known) == wanted for known, one in self._wide.country_names.items())

    def country_coded(self, code: str) -> PlaceDTO | None:
        return self._wide.country_codes.get(code)

    def provinces_named(self, name: str) -> Sequence[PlaceDTO]:
        return self._wide.province_names.get(without_the(name), ())

    def provinces_coded(self, code: str) -> Sequence[PlaceDTO]:
        return self._wide.province_codes.get(code, ())

    def towns_named(self, name: str) -> Sequence[PlaceDTO]:
        """Of the names given to `load_towns`, the oldest row first. Towns, villages and islands, resorts and marinas."""
        return self._towns.named(name)

    def waters_named(self, name: str) -> Sequence[PlaceDTO]:
        """Beaches and bays."""
        return self._waters.named(name)

    def districts_named(self, name: str) -> Sequence[PlaceDTO]:
        return self._districts.named(name)

    def divisions_named(self, name: str) -> Sequence[PlaceDTO]:
        """Second-level divisions, wide ones: a regency, a canton."""
        return self._divisions.named(name)

    def is_own(self, place: PlaceDTO) -> bool:
        """The project's own: it goes before every other row of its name."""
        return place.table == "place" and place.id in self.own.places

    def first(self, place: PlaceDTO) -> tuple[bool, bool, int]:
        """To sort by. Of several rows for one place the oldest stands for them, and a city was here before any `Place`; but an own one goes before all."""
        return not self.is_own(place), place.table == "place", place.id

    def people(self, place: PlaceDTO) -> int:
        """How many live there, 0 where no source says it. A city has the figure of the place that is linked to it."""
        return self._people.get((place.table, place.id), 0)

    def is_island(self, place: PlaceDTO) -> bool:
        """Also the city that is linked to an island, though its kind is "town"."""
        return (place.table, place.id) in self._islands

    def islands_named(self, name: str) -> Sequence[PlaceDTO]:
        """With or without the word: "Eleuthera" is also Eleuthera Island."""
        return self._islands_named.named(name)

    def province_of_island(self, island: PlaceDTO) -> PlaceDTO | None:
        """The province that is the island itself: of its name, with or without the word, and not another one than it lies in."""
        *_, country = island.parents
        around = [wider for wider in island.parents if wider.kind == "province"]
        name = plain_name(island.name)
        bare = _THE_WORD_ISLAND.sub("", name)
        for province in (*self.provinces_named(name), *self.provinces_named(bare)):
            if country in province.parents and province in (around or [province]):
                return province
        for province in around:
            called = plain_name(province.name)
            if _THE_WORD_ISLAND.sub("", called) == bare or self.is_spelling(called, island):
                return province
        return None

    def is_spelling(self, name: str, place: PlaceDTO) -> bool:
        """`name` is one of the spellings that a source has for it."""
        key = place.table, place.id
        return key in self._spelled.get(name, ()) or key in self._wide.spelled.get(name, ())

    def load_towns(self, names: Collection[str], country_ids: Collection[int] | None) -> None:
        """Read the towns and places of these names; `None` is every country."""
        if not names:
            return
        self._load_cities(names, country_ids)
        if self.has_sources:
            self._load_places(names, country_ids)
        self._add_own_places()
        for places in (self._towns, self._waters, self._districts, self._divisions, self._islands_named):
            places.close(self.first)

    def _load_cities(self, names: Collection[str], country_ids: Collection[int] | None) -> None:
        from ..models import City

        rows = City.objects.filter(is_active=True)
        if country_ids is not None:
            rows = rows.filter(country_id__in=country_ids)
        if len(names) <= _FEW_NAMES:
            spelled = [*names, *(f"the {name}" for name in names)]
            rows = rows.annotate(lower_name=Lower("name")).filter(Q(lower_name__in=spelled) | Q(name__regex=_NOT_SIMPLE))
        columns = ("id", "name", "latitude", "longitude", "state_id", "country_id")
        for pk, name, latitude, longitude, state_id, country_id in rows.order_by("id").values_list(*columns).iterator():
            plain = plain_name(name)
            if country_id in self._countries and (plain in names or without_the(plain) in names):
                self._towns.add(plain, self._city(pk, name, latitude, longitude, state_id, country_id))

    def _load_places(self, names: Collection[str], country_ids: Collection[int] | None) -> None:
        from ..models import PlaceName

        rows = PlaceName.objects.filter(place__is_active=True, country_id__in=self._countries if country_ids is None else country_ids)
        rows = rows.exclude(place__source=OWN)
        # A place that is a city which the project has hidden is hidden too.
        rows = rows.filter(Q(place__city=None) | Q(place__city__is_active=True))
        if len(names) <= _FEW_NAMES:
            rows = rows.filter(plain__in=[*names, *(form for name in names for form in (f"the {name}", f"{name} island", f"{name} islands", f"isla {name}"))])
        place = ("id", "name", "latitude", "longitude", "state_id", "country_id", "kind")
        city = ("id", "name", "latitude", "longitude", "state_id", "country_id")
        parent = ("id", "name", "latitude", "longitude", "kind")
        columns = ("place__population", "plain", *(f"place__{name}" for name in place), *(f"place__city__{name}" for name in city), *(f"place__parent__{name}" for name in parent))
        for people, plain, *row in rows.order_by().values_list(*columns).iterator():
            is_named, island = plain in names or without_the(plain) in names, _THE_WORD_ISLAND.sub("", plain) if row[6] == "island" else None
            if not is_named and island not in names:
                continue
            found = self._city(*row[7:13]) if row[7] is not None else self._place(row[:7], row[13:])
            if found and island:
                self._islands.add((found.table, found.id))
                self._islands_named.add(plain, found)
                self._islands_named.add(island, found)
            if found and is_named:
                key = found.table, found.id
                self._spelled[plain].add(key)
                self._people[key] = max(people, self._people.get(key, 0))
                self._group(found.kind).add(plain, found)

    def _group(self, kind: str) -> _ByName:
        return {"beach": self._waters, "bay": self._waters, "district": self._districts, "division": self._divisions}.get(kind, self._towns)

    def _add_own_places(self) -> None:
        """All of them: they are few, and need no query. Not among `islands_named`, for how wide an own island is needs no guess."""
        for row in self.own.places.values():
            if found := self._own_place(row):
                key = found.table, found.id
                if row.kind == "island":
                    self._islands.add(key)
                for plain in self.own.spellings.get(row.id, ()):
                    self._spelled[plain].add(key)
                    self._group(row.kind).add(plain, found)

    def _own_place(self, row: OwnRow) -> PlaceDTO | None:
        if not (around := self._around(row.state_id, row.country_id)):
            return None
        wider = self._own_chain(self.own.places.get(row.parent_id))
        if row.kind != "island":
            wider += [one for one in self._islands_around(row.latitude, row.longitude, row.country_id) if one not in wider]
        parents = (*self._own_parents(sorted(wider, key=lambda one: one.radius_km or 0)), *around)
        return self._own_dto(row).model_copy(update={"parents": parents})

    def _own_dto(self, row: OwnRow) -> PlaceDTO:
        return PlaceDTO(
            table="place", id=row.id, name=row.name, kind=row.kind, latitude=row.latitude, longitude=row.longitude, radius_km=row.radius_km,
            parents=self._around(row.state_id, row.country_id),
        )

    def _own_parents(self, rows: Sequence[OwnRow]) -> tuple[PlaceDTO, ...]:
        return tuple(self._own_dto(row) for row in rows)

    def _own_chain(self, row: OwnRow | None) -> list[OwnRow]:
        """It and what it lies in, by `parent`."""
        chain: list[OwnRow] = []
        while row and row not in chain:
            chain.append(row)
            row = self.own.places.get(row.parent_id)
        return chain

    def _islands_around(self, latitude: float, longitude: float, country_id: int) -> list[OwnRow]:
        """The own island whose circle holds the point, the narrowest of them, and what that one lies in. No other source says what lies on an island."""
        for island in self._own_islands:
            if island.country_id == country_id and haversine_km(latitude, longitude, island.latitude, island.longitude) <= island.radius_km:
                return self._own_chain(island)
        return []

    def _city(self, pk, name, latitude, longitude, state_id, country_id) -> PlaceDTO | None:
        if corrected := self.own.cities.get(pk):
            latitude, longitude = corrected.latitude, corrected.longitude
        if parents := self._around(state_id, country_id):
            parents = (*self._own_parents(self._islands_around(latitude, longitude, country_id)), *parents)
            return PlaceDTO(table="city", id=pk, name=name, kind="town", latitude=latitude, longitude=longitude, parents=parents)

    def _place(self, own, parent) -> PlaceDTO | None:
        pk, name, latitude, longitude, state_id, country_id, kind = own
        if not (parents := self._around(state_id, country_id)):
            return None
        if kind not in ("island", "division"):
            parents = (*self._own_parents(self._islands_around(latitude, longitude, country_id)), *parents)
        if parent[0] is not None:
            parent_id, parent_name, parent_latitude, parent_longitude, parent_kind = parent
            wider = PlaceDTO(
                table="place", id=parent_id, name=parent_name, kind=parent_kind, latitude=parent_latitude, longitude=parent_longitude, parents=parents,
            )
            parents = (wider, *parents)
        return PlaceDTO(table="place", id=pk, name=name, kind=kind, latitude=latitude, longitude=longitude, parents=parents)

    def _around(self, state_id: int | None, country_id: int) -> tuple[PlaceDTO, ...]:
        country, province = self._countries.get(country_id), self._provinces.get(state_id)
        return tuple(wider for wider in (province, country) if wider) if country else ()

    def load_extents(self, province_ids: Collection[int]) -> None:
        """Read where all the towns of these provinces lie, each province once."""
        from ..models import City

        if unread := set(province_ids) - self._extents.keys():
            self._extents.update({province_id: [] for province_id in unread})
            rows = City.objects.filter(is_active=True, state_id__in=unread).order_by()
            for province_id, pk, latitude, longitude in rows.values_list("state_id", "id", "latitude", "longitude").iterator():
                corrected = self.own.cities.get(pk)
                self._extents[province_id].append((corrected.latitude, corrected.longitude) if corrected else (latitude, longitude))

    def extent(self, province: PlaceDTO) -> Sequence[tuple[float, float]]:
        return self._extents.get(province.id, ())
