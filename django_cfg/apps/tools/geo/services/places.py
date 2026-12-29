"""
Loading places from a source into Place and PlaceName, one country after the other.

A run compares and then writes what differs, so a second one writes nothing. City, State and Country are read; the only row it
may add there is a province that our table lacks (`provinces.py`).
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Collection, Iterator
from dataclasses import dataclass, field
from itertools import batched
from pathlib import Path
from typing import TYPE_CHECKING, NamedTuple

from django.core.exceptions import ImproperlyConfigured
from django.db import router, transaction

from .database import without_the
from .geonames import CountryFile, Feature, GeoNamesError, GeoNamesFiles
from .provinces import (
    NEW_STATE_ID,
    Division,
    Town,
    TownsByPoint,
    bare_name,
    forms,
    match_by_name,
    spellings,
)
from .validation import haversine_km
from .wide_names import forget_wide_names

if TYPE_CHECKING:
    from django_cfg.models.django.geo import GeoNames

SOURCE = "geonames"
#: One name in one province so near to a city is that city: a town may be marked at its other end.
SAME_TOWN_KM = 30
SAME_PLACE_KM = 10

_BATCH = 1000
_FIELDS = ("name", "kind", "country_id", "state_id", "city_id", "latitude", "longitude", "population", "is_active")


def shared_database() -> str:
    """The alias that a load writes to."""
    from ..models import City, Country, Place, PlaceName, State

    using = router.db_for_write(Place)
    if any(router.db_for_write(model) != using for model in (Country, State, City, PlaceName)):
        raise ImproperlyConfigured("Geo countries, states, cities and places must share one writable database")
    return using


class _Held(NamedTuple):
    pk: int
    values: tuple  # as _FIELDS
    parent: str | None  # by its source_id
    names: dict[str, tuple[int, str, int]]  # the plain form: row, spelling, country


@dataclass
class Report:
    """What a run changed in one country, or would change."""

    country: str
    in_source: int = 0
    added: int = 0
    changed: int = 0
    switched_off: int = 0
    same_as_a_city: int = 0
    spellings_added: int = 0
    spellings_removed: int = 0
    divisions: list[Division] = field(default_factory=list)
    states: dict[int, str] = field(default_factory=dict)  # the names, those that would be added included

    @property
    def new_states(self) -> list[Division]:
        return [division for division in self.divisions if division.by == "new"]


class PlaceLoader:
    """Loads what `GeoNames(...)` of the config names."""

    def __init__(self, source: GeoNames, folder: Path | None = None) -> None:
        self._source = source
        self._files = GeoNamesFiles(folder)
        self._using = shared_database()

    def run(self, code: str, write: bool = False) -> Report:
        """One country, in one transaction. Without `write` nothing is changed."""
        with self._files.country(code) as file:
            if not write:
                return _CountryRun(self._source, file, self._using, False).run()
            with transaction.atomic(using=self._using):
                report = _CountryRun(self._source, file, self._using, True).run()
        forget_wide_names(self._using)
        return report

    def left_out(self, write: bool = False) -> dict[str, int]:
        """The countries that were loaded once and that the config names no more: how many of their places are switched off."""
        from ..models import Country, Place

        found = {}
        places = Place.objects.using(self._using).filter(source=SOURCE, is_active=True)
        ids = places.order_by().values_list("country_id", flat=True).distinct()
        for pk, code in Country.objects.using(self._using).filter(pk__in=ids).order_by("iso2").values_list("pk", "iso2"):
            if code not in self._source.all_countries:
                gone = places.filter(country_id=pk)
                found[code] = gone.update(is_active=False) if write else gone.count()
        return found


class _CountryRun:
    def __init__(self, source: GeoNames, file: CountryFile, using: str, write: bool) -> None:
        from ..models import City, Country, State

        self._file, self._using, self._write = file, using, write
        self._kinds = frozenset({*source.kinds, "division"})
        self._wanted_provinces = source.states.get(file.code)
        self._country = Country.objects.using(using).filter(iso2=file.code).first()
        if self._country is None:
            raise GeoNamesError(f"{file.code} is not in the table of countries. Load it first: manage.py geo_populate --force --countries {file.code}")
        self._states = dict(State.objects.using(using).filter(country=self._country).order_by("id").values_list("id", "name"))
        cities = City.objects.using(using).filter(country=self._country).order_by("id")
        towns = [Town(*row) for row in cities.values_list("id", "name", "state_id", "latitude", "longitude").iterator()]
        self._near = TownsByPoint(towns)
        self._by_name: dict[str, list[Town]] = defaultdict(list)
        for town in towns:
            for key in {without_the(form) for form in forms(town.name)}:
                self._by_name[key].append(town)
        self._divisions: dict[str, Division] = {}
        self._chosen: set[str] | None = None  # the codes of admin1 to load; None is all
        self._seats: dict[tuple[str, str], list[tuple[str, str]]] = defaultdict(list)  # admin1 and plain name: admin2 and source_id of a division
        self._division_rows: dict[str, int] = {}  # by source_id
        self._report = Report(file.code, states=dict(self._states))

    def run(self) -> Report:
        country_names = self._read_divisions()
        match_by_name(self._divisions.values(), self._states)
        self._chosen = self._choose()
        self._decide_the_rest()
        self._report.divisions = [
            division for code, division in sorted(self._divisions.items()) if self._chosen is None or code in self._chosen
        ]
        self._add_states()
        self._save_spellings(country_names)
        self._save_places()
        return self._report

    # --- Provinces ---

    def _read_divisions(self) -> set[str]:
        """The divisions with all their spellings, and those of the country."""
        self._divisions = {code: Division(admin1) for code, admin1 in self._file.admin1.items()}
        country_names: set[str] = set()
        for feature in self._file.features():
            if feature.feature.startswith("A.PCL") and feature.feature != "A.PCLH":
                country_names |= {feature.name, *feature.other_names}
            elif feature.feature == "A.ADM1" and (division := self._divisions.get(feature.admin1)):
                division.other_names = (feature.name, *feature.other_names)
                division.point = (feature.latitude, feature.longitude)
        return country_names

    def _choose(self) -> set[str] | None:
        """The provinces that `GeoNames(states=...)` names, by any spelling of theirs or of ours."""
        if self._wanted_provinces is None:
            return None
        chosen = set()
        for wanted in self._wanted_provinces:
            keys = {without_the(form) for form in forms(wanted)}
            # Its own name goes before another spelling, which two provinces can share.
            for names in (lambda one: (one.admin1.name, self._states.get(one.state_id, "")), lambda one: one.names):
                codes = [code for code, one in self._divisions.items() if keys & {without_the(form) for name in names(one) for form in forms(name)}]
                if codes:
                    break
            if len(codes) != 1:
                known = ", ".join(sorted(division.admin1.name for division in self._divisions.values()))
                raise GeoNamesError(f"{self._file.code}: {wanted!r} is {'no province' if not codes else 'more than one province'} of GeoNames. It has: {known}.")
            chosen.update(codes)
        return chosen

    def _decide_the_rest(self) -> None:
        """Rules 2 and 3 for what has no name of ours. All places of a division are asked, whatever kinds are loaded: the answer must not hang on that."""
        open_ones = {code for code, division in self._divisions.items() if division.state_id is None and (self._chosen is None or code in self._chosen)}
        if not open_ones:
            return
        near, has_places = set(), set()
        for feature in self._file.features():
            if feature.admin1 in open_ones - near and feature.kind not in (None, "division"):
                has_places.add(feature.admin1)
                if self._near.near(feature.latitude, feature.longitude):
                    near.add(feature.admin1)
        for code in open_ones:
            division = self._divisions[code]
            if code in near:
                division.by = "nearest towns"
            elif code in has_places:
                division.state_id, division.by = NEW_STATE_ID + division.admin1.id, "new"
                self._report.states[division.state_id] = division.admin1.name
            else:
                division.by = "nothing"

    def _add_states(self) -> None:
        from ..models import State

        if self._write:
            for division in self._report.new_states:
                latitude, longitude = division.point or (None, None)
                State.objects.using(self._using).create(
                    id=division.state_id, name=division.admin1.name, country=self._country, latitude=latitude, longitude=longitude,
                )

    def _state_of(self, feature: Feature) -> int | None:
        division = self._divisions.get(feature.admin1)
        if division and division.state_id is not None:
            state_id = division.state_id
        else:
            state_id = self._near.state_near(feature.latitude, feature.longitude)
        if division:
            division.places[state_id] += 1
        return state_id

    # --- Spellings of the country and its provinces ---

    def _save_spellings(self, country_names: Collection[str]) -> None:
        from ..models import PlaceName

        wanted = self._wanted_spellings(country_names)
        table = PlaceName.objects.using(self._using)
        held = {(state_id, plain): (pk, name) for pk, state_id, plain, name in table.filter(country=self._country, place=None).values_list("id", "state_id", "plain", "name")}
        gone = [pk for key, (pk, name) in held.items() if wanted.get(key) != name]
        new = [
            PlaceName(country=self._country, state_id=state_id, plain=plain, name=name)
            for (state_id, plain), name in wanted.items() if held.get((state_id, plain), (0, None))[1] != name
        ]
        self._replace_names(gone, new)

    def _wanted_spellings(self, country_names: Collection[str]) -> dict[tuple[int | None, str], str]:
        """By province (None is the country) and plain form. A name of its own goes before somebody else's spelling."""
        own = {pk: {without_the(form) for form in forms(name)} for pk, name in self._report.states.items()}
        cities = set(self._by_name)
        taken = set().union(*own.values()) | cities
        of_the_country = spellings(self._country.name, sorted(country_names))
        its_own = forms(self._country.name)
        wanted = {(None, plain): name for plain, name in of_the_country.items() if plain in its_own or without_the(plain) not in taken}
        for division in self._divisions.values():
            if division.state_id is None:
                continue
            its_names = own[division.state_id] | {bare_name(plain) for plain in own[division.state_id]}
            # Neither another province nor a city of ours: Bali is also called Denpasar, but who writes Denpasar means the city.
            others = set().union(cities - its_names, *(names for pk, names in own.items() if pk != division.state_id))
            for plain, name in spellings(self._report.states[division.state_id], division.names).items():
                if without_the(plain) not in others:
                    wanted[division.state_id, plain] = name
        return wanted

    def _replace_names(self, gone: list[int], new: list) -> None:
        from ..models import PlaceName

        self._report.spellings_added += len(new)
        self._report.spellings_removed += len(gone)
        if self._write:
            for batch in batched(gone, _BATCH):
                PlaceName.objects.using(self._using).filter(pk__in=batch).delete()
            PlaceName.objects.using(self._using).bulk_create(new, batch_size=_BATCH)

    # --- Places ---

    def _save_places(self) -> None:
        seen: set[int] = set()
        for kinds in (frozenset({"division"}), self._kinds):  # the divisions first: a seat points at its own
            for batch in batched(self._features(seen, kinds), _BATCH):
                self._save_batch(batch)
        self._report.in_source = len(seen)
        self._switch_off(seen)

    def _features(self, seen: set[int], kinds: Collection[str]) -> Iterator[Feature]:
        for feature in self._file.features():
            if feature.kind in kinds and (self._chosen is None or feature.admin1 in self._chosen) and feature.id not in seen:
                seen.add(feature.id)
                yield feature

    def _save_batch(self, features: Collection[Feature]) -> None:
        from ..models import Place, PlaceName

        held = self._held([str(feature.id) for feature in features])
        added, changed, gone, new_names = [], [], [], []
        for feature in features:
            others = (feature.ascii_name, *feature.other_names)
            if feature.kind == "division":  # "Badung Regency" is written "Badung"
                others += tuple(bare_name(plain) for plain in sorted(forms(feature.name)))
            names = spellings(feature.name, others)
            if feature.kind == "division":
                for plain in names:
                    self._seats[feature.admin1, plain].append((feature.admin2, str(feature.id)))
            values = self._values(feature, names)
            parent = self._division_of_a_seat(feature, names)
            place = Place(source=SOURCE, source_id=str(feature.id), parent_id=self._division_rows.get(parent), **dict(zip(_FIELDS, values)))
            if before := held.get(place.source_id):
                place.pk = before.pk
                if (before.values, before.parent) != (values, parent):
                    changed.append(place)
            else:
                added.append(place)
            had = before.names if before else {}
            gone += [pk for plain, (pk, name, country_id) in had.items() if (names.get(plain), self._country.pk) != (name, country_id)]
            new_names += [
                PlaceName(place=place, country=self._country, plain=plain, name=name)
                for plain, name in names.items() if had.get(plain, (0, None, None))[1:] != (name, self._country.pk)
            ]
        self._report.added += len(added)
        self._report.changed += len(changed)
        if self._write:
            Place.objects.using(self._using).bulk_create(added)
            Place.objects.using(self._using).bulk_update(changed, (*_FIELDS, "parent_id"), batch_size=200)
            for name in new_names:
                name.place_id = name.place.pk  # known only now for the added ones
            self._division_rows |= {place.source_id: place.pk for place in (*added, *changed) if place.kind == "division"}
        self._division_rows |= {source_id: place.pk for source_id, place in held.items() if place.values[1] == "division"}
        self._replace_names(gone, new_names)

    def _held(self, source_ids: Collection[str]) -> dict[str, _Held]:
        from ..models import Place, PlaceName

        rows = Place.objects.using(self._using).filter(source=SOURCE, source_id__in=source_ids).order_by()
        held = {source_id: _Held(pk, tuple(values), parent, {}) for pk, source_id, parent, *values in rows.values_list("pk", "source_id", "parent__source_id", *_FIELDS)}
        by_pk = {place.pk: place for place in held.values()}
        names = PlaceName.objects.using(self._using).filter(place__in=list(by_pk)).order_by()
        for pk, place_id, plain, name, country_id in names.values_list("pk", "place_id", "plain", "name", "country_id"):
            by_pk[place_id].names[plain] = (pk, name, country_id)
        return held

    def _values(self, feature: Feature, names: Collection[str]) -> tuple:
        state_id = self._state_of(feature)
        city = self._same_city(feature, names, state_id)
        self._report.same_as_a_city += city is not None
        return (
            feature.name, feature.kind, self._country.pk, state_id, city.id if city else None,
            feature.latitude, feature.longitude, feature.population, True,
        )

    def _division_of_a_seat(self, feature: Feature, names: Collection[str]) -> str | None:
        """The division that has the name of this town or village and holds it: its seat. A village of that name in another division is none."""
        if feature.kind not in ("town", "village"):
            return None
        named_so = [division for plain in names for division in self._seats.get((feature.admin1, plain), ())]
        return next((source_id for admin2, source_id in named_so if feature.admin2 in ("", admin2)), None)

    def _same_city(self, feature: Feature, names: Collection[str], state_id: int | None) -> Town | None:
        """The nearest city of one of these names, in the same province where both know theirs."""
        if feature.kind == "division":
            return None
        reach = SAME_TOWN_KM if feature.kind in ("town", "village") else SAME_PLACE_KM
        towns = {town.id: town for plain in names for town in self._by_name.get(without_the(plain), ()) if None in (state_id, town.state_id) or town.state_id == state_id}
        near = [
            (km, town.id) for town in towns.values()
            if (km := haversine_km(feature.latitude, feature.longitude, town.latitude, town.longitude)) <= reach
        ]
        return towns[min(near)[1]] if near else None

    def _switch_off(self, seen: set[int]) -> None:
        from ..models import Place

        table = Place.objects.using(self._using)
        active = table.filter(source=SOURCE, country=self._country, is_active=True).order_by().values_list("pk", "source_id")
        gone = [pk for pk, source_id in active.iterator() if int(source_id) not in seen]
        self._report.switched_off = len(gone)
        if self._write:
            for batch in batched(gone, _BATCH):
                table.filter(pk__in=batch).update(is_active=False)


__all__ = ["SOURCE", "PlaceLoader", "Report", "shared_database"]
