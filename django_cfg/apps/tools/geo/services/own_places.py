"""
Loading the project's own list of places, `GeoConfig(own_places="myproject.geo_places.PLACES")`, into Place and PlaceName.

The list is compared as a whole and written in one transaction, or not at all when something in it is wrong. Only rows with the source "own"
are read and written; what other sources have stays as it is.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from typing import NamedTuple

from django.db import transaction
from django.utils.module_loading import import_string

from django_cfg.models.django.geo import OwnPlace

from .addresses import SAME_PLACE_KM, read_many
from .comparison import MOVED_KM
from .database import without_the
from .own_rows import SOURCE
from .place_names import TableNames
from .places import shared_database
from .provinces import bare_name, forms
from .schemas import PlaceDTO
from .towns import Nearest
from .validation import DEFAULT_MAX_DISTANCE_KM, haversine_km
from .wide_names import forget_wide_names

_FIELDS = ("name", "kind", "country_id", "state_id", "city_id", "latitude", "longitude", "radius_km", "is_active")


class OwnPlacesError(Exception):
    """The list cannot be loaded. `problems` has a line for each reason."""

    def __init__(self, problems: Sequence[str]) -> None:
        super().__init__("\n".join(problems))
        self.problems = list(problems)


class _Wanted(NamedTuple):
    """What the row of an entry should hold."""

    values: tuple  # as _FIELDS
    parent: str | None  # its key
    names: dict[str, str]  # the plain form, and as it is written


@dataclass
class OwnReport:
    """What a run changed, or would change, by the keys of the list."""

    in_list: int = 0
    corrected_cities: int = 0
    added: list[str] = field(default_factory=list)
    changed: dict[str, list[str]] = field(default_factory=dict)  # which fields
    switched_off: list[str] = field(default_factory=list)
    spellings_added: int = 0
    spellings_removed: int = 0
    warnings: list[str] = field(default_factory=list)


# --- The list by itself -------------------------------------------------------


def read_list(path: str) -> list[OwnPlace]:
    """The entries, when each is one and all of them agree; else OwnPlacesError."""
    try:
        places = import_string(path)
    except Exception as error:  # whatever the project's module raises, a wrong OwnPlace(...) included
        raise OwnPlacesError([f"{path} cannot be read. {type(error).__name__}: {error}"]) from error
    if not isinstance(places, (list, tuple)):
        raise OwnPlacesError([f"{path} is no list of OwnPlace(...) but {type(places).__name__}."])
    if strange := [f"{path}[{at}] is no OwnPlace(...) but {type(place).__name__}." for at, place in enumerate(places) if not isinstance(place, OwnPlace)]:
        raise OwnPlacesError(strange)
    if problems := _disagreements(places):
        raise OwnPlacesError(problems)
    return list(places)


def _disagreements(places: Sequence[OwnPlace]) -> list[str]:
    by_key = {place.key: place for place in places}
    problems = [f"{key}: the key is there {count} times." for key, count in Counter(place.key for place in places).items() if count > 1]
    cities = Counter(place.city for place in places if place.city is not None)
    problems += [f"City {pk} is corrected {count} times." for pk, count in cities.items() if count > 1]
    for place in places:
        if place.parent is None:
            continue
        if place.parent not in by_key:
            problems.append(f"{place.key}: its parent {place.parent!r} is not in the list.")
        elif by_key[place.parent].city is not None:
            problems.append(f"{place.key}: its parent {place.parent!r} is the point of a City, and nothing lies in a point.")
        elif _goes_in_a_circle(place, by_key):
            problems.append(f"{place.key}: its parents go in a circle, it lies in itself.")
    return problems


def _goes_in_a_circle(place: OwnPlace, by_key: dict[str, OwnPlace]) -> bool:
    seen, wider = set(), place.parent
    while wider in by_key and wider not in seen:
        seen.add(wider)
        wider = by_key[wider].parent
    return place.key in seen


# --- The list and the tables --------------------------------------------------


class OwnPlaceLoader:
    """`problems` says why the tables cannot take the list; `run` compares the two, and writes."""

    def __init__(self, places: Sequence[OwnPlace]) -> None:
        self._places = places
        self._by_key = {place.key: place for place in places}
        self._using = shared_database()
        self._read_tables()
        self.problems: list[str] = []
        self._warnings: list[str] = []
        self._wanted: dict[str, _Wanted] = {}
        for place in places:
            self._wanted[place.key] = self._city(place) if place.city is not None else self._place(place)

    def run(self, write: bool = False) -> OwnReport:
        if self.problems:
            raise OwnPlacesError(self.problems)
        warnings = [*self._warnings, *self._points_far_off()]
        report = OwnReport(in_list=len(self._places), corrected_cities=sum(place.city is not None for place in self._places), warnings=warnings)
        if not write:
            self._save(report, False)
            return report
        with transaction.atomic(using=self._using):
            self._save(report, True)
        forget_wide_names(self._using)
        return report

    def _read_tables(self) -> None:
        from ..models import City, Country, PlaceName, State

        codes = {place.country for place in self._places if place.country}
        self._countries = dict(Country.objects.using(self._using).filter(iso2__in=codes).values_list("iso2", "id"))
        cities = City.objects.using(self._using).filter(pk__in=[place.city for place in self._places if place.city is not None])
        self._cities = {pk: row for pk, *row in cities.values_list("id", "name", "country_id", "country__iso2", "state_id", "latitude", "longitude")}
        self._states: dict[int, str] = {}
        self._states_of: dict[int, list[str]] = defaultdict(list)  # by country
        self._states_named: dict[tuple[int, str], set[int]] = defaultdict(set)
        ids = list(self._countries.values())
        for pk, name, country_id in State.objects.using(self._using).filter(country_id__in=ids).order_by("name").values_list("id", "name", "country_id"):
            self._states[pk] = name
            self._states_of[country_id].append(name)
            for form in forms(name):
                self._states_named[country_id, without_the(form)].add(pk)
        self._states_spelled: dict[tuple[int, str], set[int]] = defaultdict(set)
        for pk, plain, country_id in PlaceName.objects.using(self._using).filter(state__in=list(self._states)).values_list("state_id", "plain", "country_id"):
            self._states_spelled[country_id, without_the(plain)].add(pk)
        for (country_id, name), pks in self._states_named.items():
            self._states_spelled[country_id, bare_name(name)] |= pks

    def _place(self, place: OwnPlace) -> _Wanted:
        country_id = self._countries.get(place.country)
        if country_id is None:
            self.problems.append(f"{place.key}: {place.country} is not in the table of countries. Load it first: manage.py geo_populate --force --countries {place.country}")
        state_id = self._state(place, country_id) if country_id is not None else None
        names: dict[str, str] = {}
        for written in (place.name, *place.names):
            for plain in sorted(forms(written)):
                if len(plain) <= 200:
                    names.setdefault(plain, written)
        values = (place.name, place.kind, country_id, state_id, None, place.latitude, place.longitude, place.radius_km, True)
        return _Wanted(values, place.parent, names)

    def _state(self, place: OwnPlace, country_id: int) -> int | None:
        named = place
        while named.state is None and named.parent in self._by_key:  # `read_list` has seen that it ends
            named = self._by_key[named.parent]
        if named.state is None or named.country != place.country:
            if place.kind != "island" and country_id in self._states_of:
                self._warnings.append(f"{place.key}: no `state`, so an address that names a province does not find it.")
            return None
        found: set[int] = set()
        # The name of ours goes before another spelling, which two provinces can share.
        for known in (self._states_named, self._states_spelled):
            found = found or {pk for form in forms(named.state) for pk in known.get((country_id, without_the(form)), ())}
        if len(found) == 1:
            return found.pop()
        ours = ", ".join(self._states_of.get(country_id, ())) or "none"
        self.problems.append(f"{place.key}: {named.state!r} is {'more than one province' if found else 'no province'} of {place.country}. The table has: {ours}.")
        return None

    def _city(self, place: OwnPlace) -> _Wanted:
        if place.city not in self._cities:
            self.problems.append(f"{place.key}: there is no City {place.city}.")
            return _Wanted((), None, {})
        name, country_id, code, state_id, *_ = self._cities[place.city]
        if place.country and place.country != code:
            self.problems.append(f"{place.key}: City {place.city} is {name} in {code}, not in {place.country}.")
        return _Wanted((name, "town", country_id, state_id, place.city, place.latitude, place.longitude, None, True), None, {})

    def _points_far_off(self) -> list[str]:
        """A sign that is missing, or latitude and longitude the wrong way round. Only a warning: an island can lie alone."""
        from ..models import City

        countries = {wanted.values[_FIELDS.index("country_id")] for wanted in self._wanted.values()}
        rows = City.objects.using(self._using).filter(country_id__in=countries).order_by()
        towns = Nearest(rows.values_list("latitude", "longitude", "country_id").iterator()).by_owner()
        warnings = []
        for place in self._places:
            country_id = self._wanted[place.key].values[_FIELDS.index("country_id")]
            found = towns[country_id].anywhere((place.latitude, place.longitude)) if country_id in towns else None
            if found and found[0] - (place.radius_km or 0) > DEFAULT_MAX_DISTANCE_KM:
                warnings.append(f"{place.key}: {place.latitude}, {place.longitude} lies {found[0]:.0f} km from the nearest city of its country.")
        return warnings

    # --- Writing ---

    def _save(self, report: OwnReport, write: bool) -> None:
        from ..models import Place

        table = Place.objects.using(self._using)
        held = {row.source_id: row for row in table.filter(source=SOURCE).order_by("id")}
        keys = {row.pk: key for key, row in held.items()}
        fresh, changed = [], []
        for key, wanted in self._wanted.items():
            values = dict(zip(_FIELDS, wanted.values))
            if key not in held:
                report.added.append(key)
                held[key] = Place(source=SOURCE, source_id=key, **values)
                fresh.append(held[key])
                continue
            row = held[key]
            differs = [name for name, value in values.items() if getattr(row, name) != value]
            if keys.get(row.parent_id) != wanted.parent:
                differs.append("parent")
            if differs:
                report.changed[key] = [name.removesuffix("_id") for name in differs]
                changed.append(row)
                for name, value in values.items():
                    setattr(row, name, value)
        gone = [row for key, row in held.items() if key not in self._wanted and row.is_active]
        report.switched_off = [row.source_id for row in gone]
        if write:
            table.bulk_create(fresh)
            for key in (*report.added, *report.changed):  # a parent can come after its child, and has its number only now
                parent = self._wanted[key].parent
                held[key].parent_id = held[parent].pk if parent else None
            table.bulk_update([*fresh, *changed], (*_FIELDS, "parent_id"), batch_size=200)
            table.filter(pk__in=[row.pk for row in gone]).update(is_active=False)
        self._save_names(report, held, write)

    def _save_names(self, report: OwnReport, held: dict, write: bool) -> None:
        from ..models import PlaceName

        table = PlaceName.objects.using(self._using)
        had: dict[int, dict[tuple, int]] = defaultdict(dict)
        for pk, place_id, *spelling in table.filter(place__source=SOURCE).values_list("id", "place_id", "plain", "name", "country_id"):
            had[place_id][tuple(spelling)] = pk
        gone, new = [], []
        for key, wanted in self._wanted.items():
            row = held[key]
            before, names = had.get(row.pk, {}), {(plain, name, row.country_id) for plain, name in wanted.names.items()}
            gone += [pk for spelling, pk in before.items() if spelling not in names]
            new += [PlaceName(place_id=row.pk, plain=plain, name=name, country_id=country_id) for plain, name, country_id in sorted(names - before.keys())]
        report.spellings_added, report.spellings_removed = len(new), len(gone)
        if write:
            table.filter(pk__in=gone).delete()
            table.bulk_create(new)

    # --- What the list no longer needs ---

    def needless(self) -> dict[str, str]:
        """The entries whose names `resolve` answers rightly without this list, each with the place that it then finds."""
        asked = [(place, name, address) for place in self._places if place.city is None for name in (place.name, *place.names) for address in self._addresses(place, name)]
        names = TableNames(with_own=False)
        answers = read_many([(address, place.country) for place, _, address in asked], names) if asked else []
        found: dict[str, PlaceDTO] = {}
        unknown: dict[str, list[str]] = defaultdict(list)
        for (place, name, _), (_, answer) in zip(asked, answers):
            if answer.reason == "named" and answer.place and self._is_there(place, answer.place, names.is_island):
                found.setdefault(place.key, answer.place)
            elif name not in unknown[place.key]:
                unknown[place.key].append(name)
        told = {place.key: self._corrected_since(place) for place in self._places if place.city is not None}
        for place in self._places:
            if place.key in found and place.name not in unknown[place.key]:
                without = found[place.key]
                told[place.key] = f"{place.name!r} is found without it: {without.name} ({without.kind}, {without.table} {without.id})."
                if unknown[place.key]:
                    told[place.key] += f" Only for these spellings it is needed: {', '.join(unknown[place.key])}."
        return {place.key: told[place.key] for place in self._places if told.get(place.key)}

    def _addresses(self, place: OwnPlace, name: str) -> list[str]:
        """Alone and with its province, as addresses have it."""
        state_id = self._wanted[place.key].values[_FIELDS.index("state_id")]
        return [name] if state_id is None else [name, f"{name}, {self._states[state_id]}"]

    @staticmethod
    def _is_there(place: OwnPlace, found: PlaceDTO, is_island: Callable[[PlaceDTO], bool]) -> bool:
        """In its circle; for an island only another island is that, and no village on it."""
        if None in (found.latitude, found.longitude) or (place.kind == "island" and not is_island(found)):
            return False
        return haversine_km(place.latitude, place.longitude, found.latitude, found.longitude) <= (place.radius_km or SAME_PLACE_KM)

    def _corrected_since(self, place: OwnPlace) -> str:
        name, *_, latitude, longitude = self._cities[place.city]
        is_there = haversine_km(place.latitude, place.longitude, latitude, longitude) <= MOVED_KM
        return f"the row of City {place.city} ({name}) stands there by itself now." if is_there else ""


__all__ = ["OwnPlaceLoader", "OwnPlacesError", "OwnReport", "read_list"]
