"""Where `resolve` looks names up. Today the tables Country, State and City; the reading of an address (`addresses.py`) knows nothing of them."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Collection, Sequence

from django.db.models import Q
from django.db.models.functions import Lower

from .database import plain_name, without_the
from .schemas import PlaceDTO

#: Up to so many names the database leaves out the towns that cannot be meant; past it all towns of the countries are read.
_FEW_NAMES = 500
#: A name the database cannot compare: it knows no accents, no punctuation and no doubled spaces.
_NOT_SIMPLE = r"[^a-zA-Z0-9 ]|  |^ | $"


class TableNames:
    """The names of one call: countries and provinces at once, towns with `load_towns`. Then `load_extents`, if at all: four queries, however many addresses."""

    def __init__(self) -> None:
        self._countries: dict[int, PlaceDTO] = {}
        self._provinces: dict[int, PlaceDTO] = {}
        self._country_names: dict[str, PlaceDTO] = {}
        self._country_codes: dict[str, PlaceDTO] = {}
        self._province_names: dict[str, list[PlaceDTO]] = defaultdict(list)
        self._province_codes: dict[str, list[PlaceDTO]] = defaultdict(list)
        self._towns: dict[str, list[PlaceDTO]] = defaultdict(list)
        self._towns_with_the: dict[str, list[PlaceDTO]] = defaultdict(list)
        self._extents: dict[int, list[tuple[float, float]]] = defaultdict(list)
        self._load_countries()
        self._load_provinces()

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
        """Of the names given to `load_towns`, the oldest row first. "Valley" is The Valley only where no town is called Valley."""
        return self._towns.get(name) or self._towns_with_the.get(name, ())

    def load_towns(self, names: Collection[str], country_ids: Collection[int] | None) -> None:
        """Read the towns of these names; `None` is every country."""
        from ..models import City

        if not names:
            return
        rows = City.objects.filter(is_active=True)
        if country_ids is not None:
            rows = rows.filter(country_id__in=country_ids)
        if len(names) <= _FEW_NAMES:
            spelled = [*names, *(f"the {name}" for name in names)]
            rows = rows.annotate(lower_name=Lower("name")).filter(Q(lower_name__in=spelled) | Q(name__regex=_NOT_SIMPLE))
        columns = ("id", "name", "latitude", "longitude", "state_id", "country_id")
        for pk, name, latitude, longitude, state_id, country_id in rows.order_by("id").values_list(*columns).iterator():
            plain = plain_name(name)
            country = self._countries.get(country_id)
            bare = without_the(plain)
            if country and (plain in names or bare in names):
                province = self._provinces.get(state_id)
                parents = (province, country) if province else (country,)
                town = PlaceDTO(table="city", id=pk, name=name, kind="town", latitude=latitude, longitude=longitude, parents=parents)
                self._towns[plain].append(town)
                if bare != plain:
                    self._towns_with_the[bare].append(town)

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

    def _load_provinces(self) -> None:
        from ..models import State

        rows = State.objects.filter(is_active=True, country_id__in=self._countries).order_by("id")
        for pk, name, code, country_id, latitude, longitude in rows.values_list("id", "name", "iso2", "country_id", "latitude", "longitude"):
            parents = (self._countries[country_id],)
            province = self._provinces[pk] = PlaceDTO(table="state", id=pk, name=name, kind="province", latitude=latitude, longitude=longitude, parents=parents)
            self._province_names[without_the(plain_name(name))].append(province)
            if code:
                self._province_codes[code.upper()].append(province)
