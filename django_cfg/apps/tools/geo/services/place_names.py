"""
Where `resolve` looks names up; the reading of an address (`addresses.py`) knows nothing of the tables.

They are Country, State and City, and for a project that names a source of places also Place and PlaceName: more places, and other
spellings of all four. A place that is linked to a city is that city.
"""

from __future__ import annotations

import re
from collections import defaultdict
from collections.abc import Collection, Sequence

from django.db.models import Q
from django.db.models.functions import Lower

from django_cfg.core.state import get_current_config

from .database import plain_name, without_the
from .schemas import PlaceDTO

#: Up to so many names the database leaves out the towns that cannot be meant; past it all towns of the countries are read.
_FEW_NAMES = 500
#: A name the database cannot compare: it knows no accents, no punctuation and no doubled spaces.
_THE_WORD_ISLAND = re.compile(r"^isla | islands?$")
_NOT_SIMPLE = r"[^a-zA-Z0-9 ]|  |^ | $"


def _has_sources() -> bool:
    geo = getattr(get_current_config(), "geo", None)
    return bool(geo and geo.sources)


class _ByName:
    """Places by their plain name. `named` answers after `close`."""

    def __init__(self) -> None:
        self._added: dict[str, dict[tuple[str, int], PlaceDTO]] = defaultdict(dict)  # a place comes once for each spelling
        self._exactly: dict[str, list[PlaceDTO]] = {}
        self._with_the: dict[str, list[PlaceDTO]] = {}

    def add(self, plain: str, place: PlaceDTO) -> None:
        self._added[plain][place.table, place.id] = place

    def close(self) -> None:
        self._exactly = {name: sorted(places.values(), key=older_first) for name, places in self._added.items()}
        self._with_the = {bare: places for name, places in self._exactly.items() if (bare := without_the(name)) != name}

    def named(self, name: str) -> Sequence[PlaceDTO]:
        """"Valley" is The Valley only where nothing is called Valley."""
        return self._exactly.get(name) or self._with_the.get(name, ())


def older_first(place: PlaceDTO) -> tuple[bool, int]:
    """Of several rows for one place the oldest stands for them, and a city was here before any `Place`."""
    return place.table == "place", place.id


class TableNames:
    """
    The names of one call: countries and provinces at once, towns with `load_towns`, then `load_extents`, if at all.

    Four queries however many addresses, and two more, for spellings and for places, in a project that names a source.
    """

    def __init__(self) -> None:
        self._countries: dict[int, PlaceDTO] = {}
        self._provinces: dict[int, PlaceDTO] = {}
        self._country_names: dict[str, PlaceDTO] = {}
        self._country_codes: dict[str, PlaceDTO] = {}
        self._province_names: dict[str, list[PlaceDTO]] = defaultdict(list)
        self._province_codes: dict[str, list[PlaceDTO]] = defaultdict(list)
        self._towns = _ByName()
        self._waters = _ByName()
        self._districts = _ByName()
        self._divisions = _ByName()
        self._people: dict[tuple[str, int], int] = {}
        self._islands: set[tuple[str, int]] = set()
        self._islands_named = _ByName()
        self._spelled: dict[str, set[tuple[str, int]]] = defaultdict(set)
        self._extents: dict[int, list[tuple[float, float]]] = defaultdict(list)
        self._load_countries()
        self._load_provinces()
        self._has_sources = _has_sources()
        if self._has_sources:
            self._load_spellings()

    def country(self, code_or_name: str) -> PlaceDTO | None:
        """The country a caller states."""
        return self._country_codes.get(code_or_name.strip().upper()) or self.country_named(plain_name(code_or_name))

    def country_named(self, name: str) -> PlaceDTO | None:
        return self._country_names.get(without_the(name))

    def country_coded(self, code: str) -> PlaceDTO | None:
        return self._country_codes.get(code)

    def provinces_named(self, name: str) -> Sequence[PlaceDTO]:
        return self._province_names.get(without_the(name), ())

    def provinces_coded(self, code: str) -> Sequence[PlaceDTO]:
        return self._province_codes.get(code, ())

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

    def people(self, place: PlaceDTO) -> int:
        """How many live there, 0 where no source says it. A city has the figure of the place that is linked to it."""
        return self._people.get((place.table, place.id), 0)

    def is_island(self, place: PlaceDTO) -> bool:
        """Also the city that is linked to an island, though its kind is "town"."""
        return (place.table, place.id) in self._islands

    def islands_named(self, name: str) -> Sequence[PlaceDTO]:
        """With or without the word: "Eleuthera" is also Eleuthera Island."""
        return self._islands_named.named(name)

    def is_spelling(self, name: str, place: PlaceDTO) -> bool:
        """`name` is one of the spellings that a source has for it."""
        return (place.table, place.id) in self._spelled.get(name, ())

    def load_towns(self, names: Collection[str], country_ids: Collection[int] | None) -> None:
        """Read the towns and places of these names; `None` is every country."""
        if not names:
            return
        self._load_cities(names, country_ids)
        if self._has_sources:
            self._load_places(names, country_ids)
        for places in (self._towns, self._waters, self._districts, self._divisions, self._islands_named):
            places.close()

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
                group = {"beach": self._waters, "bay": self._waters, "district": self._districts, "division": self._divisions}
                group.get(found.kind, self._towns).add(plain, found)

    def _city(self, pk, name, latitude, longitude, state_id, country_id) -> PlaceDTO | None:
        if parents := self._around(state_id, country_id):
            return PlaceDTO(table="city", id=pk, name=name, kind="town", latitude=latitude, longitude=longitude, parents=parents)

    def _place(self, own, parent) -> PlaceDTO | None:
        pk, name, latitude, longitude, state_id, country_id, kind = own
        if not (parents := self._around(state_id, country_id)):
            return None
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
        """Read where all the towns of these provinces lie."""
        from ..models import City

        if province_ids:
            rows = City.objects.filter(is_active=True, state_id__in=province_ids).order_by()
            for province_id, latitude, longitude in rows.values_list("state_id", "latitude", "longitude").iterator():
                self._extents[province_id].append((latitude, longitude))

    def extent(self, province: PlaceDTO) -> Sequence[tuple[float, float]]:
        return self._extents.get(province.id, ())

    def _load_countries(self) -> None:
        from ..models import Country

        native_names = {}
        rows = Country.objects.filter(is_active=True).order_by("id")
        for pk, name, native, iso2, iso3, latitude, longitude in rows.values_list("id", "name", "native", "iso2", "iso3", "latitude", "longitude"):
            country = self._countries[pk] = PlaceDTO(table="country", id=pk, name=name, kind="country", latitude=latitude, longitude=longitude)
            self._country_names.setdefault(without_the(plain_name(name)), country)
            native_names.setdefault(without_the(plain_name(native or name)), country)
            self._country_codes.update({code.upper(): country for code in (iso2, iso3) if code})
        self._country_names = native_names | self._country_names
        if britain := self._country_codes.get("GB"):
            self._country_codes.setdefault("UK", britain)  # reserved by ISO for it, and what people write

    def _load_spellings(self) -> None:
        """What a source calls our countries and provinces. A name that a country has itself is never taken from it."""
        from ..models import PlaceName

        rows = PlaceName.objects.filter(place=None, country_id__in=self._countries).order_by("country_id", "id")
        for plain, state_id, country_id in rows.values_list("plain", "state_id", "country_id").iterator():
            name, owner = without_the(plain), self._countries[country_id] if state_id is None else self._provinces.get(state_id)
            if owner is None:
                continue  # switched off
            self._spelled[name].add((owner.table, owner.id))
            if state_id is None:
                self._country_names.setdefault(name, owner)
            elif owner not in self._province_names[name]:
                self._province_names[name].append(owner)

    def _load_provinces(self) -> None:
        from ..models import State

        rows = State.objects.filter(is_active=True, country_id__in=self._countries).order_by("id")
        for pk, name, code, country_id, latitude, longitude in rows.values_list("id", "name", "iso2", "country_id", "latitude", "longitude"):
            parents = (self._countries[country_id],)
            province = self._provinces[pk] = PlaceDTO(table="state", id=pk, name=name, kind="province", latitude=latitude, longitude=longitude, parents=parents)
            self._province_names[without_the(plain_name(name))].append(province)
            if code:
                self._province_codes[code.upper()].append(province)
