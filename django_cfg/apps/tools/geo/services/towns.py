"""
Where the towns and villages lie that a point is measured against (`points.py`).

The tables are asked once for all points, and the nearest town is then found in memory: neither PostGIS nor an index on the globe is needed.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Collection, Iterable, Sequence
from math import cos, degrees, floor, inf, radians, sin, sqrt

from django.db.models import Q

from .own_rows import SOURCE as OWN
from .place_names import TableNames
from .schemas import PlaceDTO
from .validation import DEFAULT_MAX_DISTANCE_KM, EARTH_RADIUS_KM, coordinates_in_domain, haversine_km

#: So far around a point its nearest town is looked for. A little more than the widest limit, which itself still counts.
REACH_KM = DEFAULT_MAX_DISTANCE_KM + 1
#: Most points have a town within the first; only the others look through the wide cubes.
_CUBES_KM = (25, REACH_KM)
#: Points far from each other are put into larger boxes until there are no more than this.
_MAX_BOXES = 40

Point = tuple[float, float]


class Nearest:
    """
    The nearest of many points, each with its owner.

    They are sorted into cubes in space and not into degrees, so the date line and the poles are places like any other.
    """

    def __init__(self, rows: Iterable[tuple[float, float, int]]) -> None:
        self._rows = [(*_in_space(latitude, longitude), latitude, longitude, owner) for latitude, longitude, owner in rows if coordinates_in_domain(latitude, longitude)]
        self._cubes: dict[float, dict[tuple[int, int, int], list]] = {}

    def __bool__(self) -> bool:
        return bool(self._rows)

    def within_reach(self, point: Point) -> tuple[float, int] | None:
        """Kilometres and owner, None when nothing lies within REACH_KM."""
        at = _in_space(*point)
        for km in _CUBES_KM:
            side = km / EARTH_RADIUS_KM  # no shorter than the straight line through the earth
            best = _closest(at, self._around(at, side))
            if best and _squared(at, best) <= side * side:
                return self._answer(point, best)
        return None

    def anywhere(self, point: Point) -> tuple[float, int] | None:
        if found := self.within_reach(point):
            return found
        return self._answer(point, self._farther_off(_in_space(*point))) if self._rows else None

    def by_owner(self) -> dict[int, Nearest]:
        """The same rows, each owner's apart."""
        apart: dict[int, Nearest] = defaultdict(lambda: Nearest(()))
        for row in self._rows:
            apart[row[5]]._rows.append(row)
        return dict(apart)

    def _farther_off(self, at: tuple[float, float, float]) -> tuple:
        """Cube by cube, the nearest first, until the next one cannot hold anything nearer."""
        side = REACH_KM / EARTH_RADIUS_KM
        to_a_corner = side * sqrt(3) / 2
        by_distance = sorted((sqrt(_squared(at, [(n + 0.5) * side for n in cube])) - to_a_corner, cube) for cube in self._cubes_of(side))
        best, shortest = None, inf
        for least, cube in by_distance:
            if least >= shortest:
                break
            row = _closest(at, self._cubes[side][cube])
            if (distance := sqrt(_squared(at, row))) < shortest:
                best, shortest = row, distance
        return best

    def _cubes_of(self, side: float) -> dict[tuple[int, int, int], list]:
        if side not in self._cubes:
            cubes = self._cubes[side] = defaultdict(list)
            for row in self._rows:
                cubes[floor(row[0] / side), floor(row[1] / side), floor(row[2] / side)].append(row)
        return self._cubes[side]

    def _around(self, at: tuple[float, float, float], side: float) -> Iterable[tuple]:
        cubes = self._cubes_of(side)
        x, y, z = (floor(value / side) for value in at)
        for i in (x - 1, x, x + 1):
            for j in (y - 1, y, y + 1):
                for k in (z - 1, z, z + 1):
                    yield from cubes.get((i, j, k), ())

    @staticmethod
    def _answer(point: Point, row: tuple) -> tuple[float, int]:
        return haversine_km(*point, row[3], row[4]), row[5]


def _in_space(latitude: float, longitude: float) -> tuple[float, float, float]:
    latitude, longitude = radians(latitude), radians(longitude)
    return cos(latitude) * cos(longitude), cos(latitude) * sin(longitude), sin(latitude)


def _squared(at: Sequence[float], row: Sequence[float]) -> float:
    return (at[0] - row[0]) ** 2 + (at[1] - row[1]) ** 2 + (at[2] - row[2]) ** 2


def _closest(at: tuple[float, float, float], rows: Iterable[tuple]) -> tuple | None:
    (x, y, z), best, shortest = at, None, inf
    for row in rows:
        squared = (x - row[0]) ** 2 + (y - row[1]) ** 2 + (z - row[2]) ** 2
        if squared < shortest:
            best, shortest = row, squared
    return best


class Towns:
    """
    The towns of one call. Load first, ask then.

    `load_around` and `load_countries` are one query each, `load_of` one for provinces and one for islands; in a project that names
    a source of places each of them is one more, for the places. The project's own places are in memory (`own_rows.py`).
    """

    def __init__(self, names: TableNames) -> None:
        self._names = names
        self._all = Nearest(())
        self._by_country: dict[int, Nearest] | None = None
        self._whole_countries: dict[int, Nearest] = {}
        self._inside: dict[tuple[str, int], Nearest] = {}

    def country_around(self, point: Point) -> int | None:
        """The country that the nearest town of all lies in, None when there is no town within reach."""
        found = self._all.within_reach(point)
        return found[1] if found else None

    def km_to_country(self, point: Point, country_id: int) -> float | None:
        """To its nearest town, None when no town of it is known."""
        if self._by_country is None:
            self._by_country = self._all.by_owner()
        found = self._by_country[country_id].within_reach(point) if country_id in self._by_country else None
        if not found and country_id in self._whole_countries:
            found = self._whole_countries[country_id].anywhere(point)
        return found[0] if found else None

    def km_inside(self, point: Point, place: PlaceDTO) -> float | None:
        """To the nearest town or place of this province or island, None when none is known."""
        found = self._inside[place.table, place.id].anywhere(point)
        return found[0] if found else None

    def load_around(self, points: Collection[Point]) -> None:
        """Read the towns of all countries around these points."""
        if points:
            self._all, self._by_country = Nearest(self._rows(_boxes(points))), None

    def load_countries(self, asked: Iterable[tuple[Point, int]]) -> None:
        """Read whole countries, for the points that no town of theirs is near; after `load_around`."""
        ids = {country_id for point, country_id in asked if self.km_to_country(point, country_id) is None}
        if ids:
            self._whole_countries = Nearest(self._rows(Q(country_id__in=ids))).by_owner()

    def load_of(self, places: Iterable[PlaceDTO]) -> None:
        """Read what lies in these provinces and on these islands, each once: "Pipe Cay, Exuma" is far from every town of Exuma."""
        unread = {key: place for place in places if (key := (place.table, place.id)) not in self._inside}
        provinces = {pk for table, pk in unread if table == "state"}
        self._names.load_extents(provinces)
        inside = {key: [(*town, place.id) for town in self._names.extent(place)] if key[0] == "state" else [] for key, place in unread.items()}
        for own in self._names.own.places.values():
            if own.state_id in provinces:
                inside["state", own.state_id].append((own.latitude, own.longitude, own.state_id))
        if self._names.has_sources:
            self._load_places(inside, provinces)
            self._load_islanders(inside, [key for key in unread if key[0] != "state"])
        self._inside.update({key: Nearest(rows) for key, rows in inside.items()})

    def _load_places(self, inside: dict, provinces: Collection[int]) -> None:
        if provinces:
            for latitude, longitude, state_id in _places().filter(_SHOWN, _ANY_KIND, state_id__in=provinces).values_list("latitude", "longitude", "state_id").iterator():
                inside["state", state_id].append((latitude, longitude, state_id))

    def _load_islanders(self, inside: dict, islands: Collection[tuple[str, int]]) -> None:
        """What has the island as its `parent`: nothing else in the tables says that it lies on it."""
        if not islands:
            return
        ids = {table: [pk for of, pk in islands if of == table] for table in ("place", "city")}
        rows = _places().filter(_SHOWN, _ANY_KIND, Q(parent_id__in=ids["place"]) | Q(parent__city_id__in=ids["city"]))
        for latitude, longitude, place_id, city_id in rows.values_list("latitude", "longitude", "parent_id", "parent__city_id").iterator():
            for key in (("place", place_id), ("city", city_id)):
                if key in inside:
                    inside[key].append((latitude, longitude, place_id))

    def _rows(self, where: Q) -> list[tuple[float, float, int]]:
        """(latitude, longitude, country) of towns and villages; a place that is a city comes as the city only.

        The own ones are all there, `where` or not: they are few, and a corrected city can be far from where its row stands.
        """
        from ..models import City

        own = self._names.own
        columns = ("latitude", "longitude", "country_id")
        cities = City.objects.filter(where, is_active=True).order_by().values_list(*columns, "id").iterator()
        rows = [row for *row, pk in cities if pk not in own.cities]
        if self._names.has_sources:
            rows += _places().filter(_A_TOWN, where, city=None).values_list(*columns).iterator()
        rows += [(city.latitude, city.longitude, city.country_id) for city in own.cities.values() if city.is_active]
        rows += [(place.latitude, place.longitude, place.country_id) for place in own.places.values() if place.kind in ("town", "village")]
        return [row for row in rows if self._names.iso2(row[2])]


#: A place that is a city which the project has hidden is hidden too.
_SHOWN = Q(city=None) | Q(city__is_active=True)
_A_TOWN = Q(kind__in=("town", "village"))
#: Not a division: it is wide, and its point is its middle.
_ANY_KIND = ~Q(kind="division")


def _places():
    """Those of a source."""
    from ..models import Place

    return Place.objects.filter(is_active=True).exclude(source=OWN).order_by()


def _boxes(points: Collection[Point]) -> Q:
    """Everything within REACH_KM of the points, and some more: one condition for all of them, however many they are."""
    size = 1
    while len(cells := {(floor(latitude / size), floor(longitude / size)) for latitude, longitude in points}) > _MAX_BOXES:
        size *= 2
    where = Q()
    for row, column in cells:
        where |= _box(row * size, column * size, size)
    return where


def _box(south: float, west: float, size: float) -> Q:
    reach = degrees(REACH_KM / EARTH_RADIUS_KM)
    south, north, east = south - reach, south + size + reach, west + size
    in_latitude = Q(latitude__range=(south, north))
    widest = max(abs(south), abs(north))
    if widest >= 89:
        return in_latitude  # near a pole all longitudes are near
    around = reach / cos(radians(widest))
    west, east = west - around, east + around
    if east - west >= 360:
        return in_latitude
    in_longitude = Q(longitude__range=(west, east))
    if west < -180:
        in_longitude |= Q(longitude__gte=west + 360)
    if east > 180:
        in_longitude |= Q(longitude__lte=east - 360)
    return in_latitude & in_longitude


__all__ = ["Nearest", "Towns", "REACH_KM"]
