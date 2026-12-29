"""
Whether a point fits what its address names.

`resolve` says what the address names, and the point is measured against it: against the place itself, or against the places in a province
or an island, which can be hundreds of kilometres long, and never against their middle; a place of the project's own by the circle it has. That the two contradict each other does not say
which of them is wrong; only the caller knows where the point comes from.
"""

from __future__ import annotations

from collections.abc import Collection, Iterable, Sequence
from decimal import Decimal
from typing import NamedTuple

from .addresses import ISLAND_KM, RIM_KM, Named, places_meant, read_many, wider_places
from .place_names import TableNames
from .schemas import PlaceDTO, PointCheck
from .towns import Point, Towns
from .validation import DEFAULT_MAX_DISTANCE_KM, coordinates_in_domain, haversine_km, is_finite_number, is_null_island

#: How far a point may lie from a place of each kind. A province and an island are measured from the nearest place in them, a district from its town.
LIMIT_KM = {"town": 50, "village": 50, "district": 50, "province": 50, "island": 50, "resort": 30, "marina": 30, "beach": 30, "bay": 30}
#: From the middle of an island that is no province and of which we know no town. Together with the next one it says how wide a thing is, so `limit_km` does not replace them.
ISLAND_MIDDLE_KM = ISLAND_KM
#: From the rim of a place that has a circle, whatever its kind: the project knows how large it is, so `limit_km` does not replace this either.
CIRCLE_KM = RIM_KM
#: From the nearest town of the country, when the address names nothing narrower.
COUNTRY_KM = DEFAULT_MAX_DISTANCE_KM

_FITS = {"province": "in_province", "island": "on_island", "country": "in_country"}
_FAR = {"province": "far_from_province", "island": "off_island", "country": "far_from_country"}


class _Measure(NamedTuple):
    place: PlaceDTO
    kind: str  # "island" also for a city that is one
    km: float
    limit: float

    @property
    def fits(self) -> bool:
        return self.km <= self.limit


class _Asked(NamedTuple):
    point: Point
    named: Named
    meant: Sequence[PlaceDTO]


def check(latitude, longitude, address: str | None, country: str | None = None, *, limit_km: float | None = None) -> PointCheck:
    """Does the point fit what `address` names? `country` is an ISO code or a name; `limit_km` replaces LIMIT_KM for this call."""
    return check_many([(latitude, longitude, address, country)], limit_km=limit_km)[0]


def check_many(rows: Iterable[tuple], *, limit_km: float | None = None) -> list[PointCheck]:
    """`check` for many (latitude, longitude, address, country) at once, in their order.

    On top of the queries of `resolve_many` four at most, ten where the project names a source of places, however many rows there are.
    """
    rows = list(rows)
    points = [_point(latitude, longitude) for latitude, longitude, *_ in rows]
    valid = [(point, address, country) for point, (_, _, address, country) in zip(points, rows) if not isinstance(point, str)]
    answers = iter(_check_valid(valid, limit_km) if valid else ())
    return [PointCheck(verdict="invalid", reason=point) if isinstance(point, str) else next(answers) for point in points]


def _point(latitude, longitude) -> Point | str:
    """The point, or the word for why it is none."""
    latitude, longitude = (float(value) if isinstance(value, Decimal) else value for value in (latitude, longitude))  # what a DecimalField gives
    if not is_finite_number(latitude) or not is_finite_number(longitude):
        return "no_number"
    if not coordinates_in_domain(latitude, longitude):
        return "out_of_range"
    return "null_island" if is_null_island(latitude, longitude) else (float(latitude), float(longitude))


def _check_valid(rows: Sequence[tuple[Point, str | None, str | None]], limit_km: float | None) -> list[PointCheck]:
    names = TableNames()
    read = read_many([(address, country) for _, address, country in rows], names)
    asked = [_Asked(point, named, places_meant(named, names)) for (point, *_), named in zip(rows, read)]
    ruler = _Ruler(names, limit_km)
    ruler.load_around(asked)
    ruler.load([place for one in asked for place in one.meant])
    measured = [ruler.measure(one.point, one.meant) for one in asked]
    # Only what does not fit is looked at again: the wider names of an address are mostly provinces, with all their towns.
    wider = [wider_places(one.named, names) if not any(it.fits for it in found) else [] for one, found in zip(asked, measured)]
    ruler.load([place for places in wider for place in places])
    return [_verdict(one, found, ruler.measure(one.point, places), ruler) for one, found, places in zip(asked, measured, wider)]


class _Ruler:
    """Measures points against places."""

    def __init__(self, names: TableNames, limit_km: float | None) -> None:
        self._names = names
        self._limits = LIMIT_KM if limit_km is None else dict.fromkeys(LIMIT_KM, limit_km)
        self._towns = Towns(names)

    def load_around(self, asked: Sequence[_Asked]) -> None:
        self._towns.load_around({one.point for one in asked if one.meant})
        self._towns.load_countries((one.point, place.id) for one in asked for place in one.meant if place.kind == "country")

    def load(self, places: Iterable[PlaceDTO]) -> None:
        self._towns.load_of(wide for place in places for wide in self._wide(_itself(place)))

    def measure(self, point: Point, places: Iterable[PlaceDTO]) -> list[_Measure]:
        """Against each of the places that can be measured; a province without a town that we know cannot."""
        return [measure for place in places if (measure := self._measure(point, place))]

    def other_country(self, point: Point, ours: Collection[int]) -> str | None:
        around = self._towns.country_around(point)
        return None if around is None or around in ours else self._names.iso2(around)

    def _measure(self, point: Point, place: PlaceDTO) -> _Measure | None:
        one = _itself(place)
        kind = self._kind(one)
        if one.radius_km is not None:
            km, limit = max(0.0, haversine_km(*point, one.latitude, one.longitude) - one.radius_km), CIRCLE_KM
        elif kind == "country":
            km, limit = self._towns.km_to_country(point, one.id), COUNTRY_KM
        elif kind == "province":
            km, limit = self._towns.km_inside(point, one), self._limits[kind]
        elif kind == "island" and (inside := [km for wide in self._wide(one) if (km := self._towns.km_inside(point, wide)) is not None]):
            km, limit = min(inside), self._limits[kind]
        else:
            km = haversine_km(*point, one.latitude, one.longitude) if coordinates_in_domain(one.latitude, one.longitude) else None
            limit = ISLAND_MIDDLE_KM if kind == "island" else self._limits[place.kind]
        return None if km is None else _Measure(place, kind, km, limit)

    def _wide(self, place: PlaceDTO) -> list[PlaceDTO]:
        """What is measured by the places in it: a province, an island, and the province that an island is. Not what has a circle."""
        if place.radius_km is not None:
            return []
        kind = self._kind(place)
        if kind == "island" and (province := self._names.province_of_island(place)):
            return [place, province]
        return [place] if kind in ("province", "island") else []

    def _kind(self, place: PlaceDTO) -> str:
        return "island" if self._names.is_island(place) else place.kind


def _itself(place: PlaceDTO) -> PlaceDTO:
    """What is measured for a place: of a district without a circle its town, the first of its parents."""
    return place.parents[0] if place.kind == "district" and place.radius_km is None else place


def _verdict(asked: _Asked, measured: Sequence[_Measure], wider: Sequence[_Measure], ruler: _Ruler) -> PointCheck:
    found = asked.named.found
    if not asked.meant:
        return PointCheck(verdict="unknown", reason="unknown_country" if found.reason == "unknown_country" else "nothing_named")
    fitting = [one for one in measured if one.fits]
    if fitting:
        best = _closest(fitting) if found.status == "one_of_several" else fitting[0]
        return _told(asked, "fits", _FITS.get(best.kind, "near_place"), best, ruler)
    if len(measured) < len(asked.meant):
        # It may lie in the one that nobody can measure.
        return PointCheck(verdict="unknown", reason="no_town_known", other_country=_other_country(asked, asked.meant[0], ruler))
    best = measured[0] if found.status == "exact" else _closest(measured)
    near = [one for one in wider if one.fits]
    verdict = "near_wider" if near else "far"
    return _told(asked, verdict, _FAR.get(best.kind, "far_from_place"), best, ruler, _closest(near).place if near else None)


def _told(asked: _Asked, verdict: str, reason: str, best: _Measure, ruler: _Ruler, near: PlaceDTO | None = None) -> PointCheck:
    other_country = _other_country(asked, best.place, ruler)
    return PointCheck(verdict=verdict, reason=reason, km=best.km, place=best.place, near=near, other_country=other_country)


def _other_country(asked: _Asked, place: PlaceDTO, ruler: _Ruler) -> str | None:
    """Another one than the address or the caller names, or, where neither does, than the one that `place` lies in."""
    return ruler.other_country(asked.point, asked.named.reading.country_ids() or {(place, *place.parents)[-1].id})


def _closest(measured: Sequence[_Measure]) -> _Measure:
    return min(measured, key=lambda one: one.km)


__all__ = ["check", "check_many", "LIMIT_KM", "ISLAND_MIDDLE_KM", "CIRCLE_KM", "COUNTRY_KM"]
