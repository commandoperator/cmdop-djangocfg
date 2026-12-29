"""
The project's own places as the tables hold them (`own_places.py` writes them).

They are some dozens and hardly ever change, so a process keeps them beside the names of countries (`wide_names.py`), and an address costs
no query for them. A row with a city is no place: it says where that City stands. A project without a list of its own is never asked for them.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Callable
from typing import NamedTuple

from django_cfg.core.state import get_current_config

SOURCE = "own"


class OwnRow(NamedTuple):
    id: int
    name: str
    kind: str
    country_id: int
    state_id: int | None
    parent_id: int | None
    latitude: float
    longitude: float
    radius_km: float | None


class CityPoint(NamedTuple):
    latitude: float
    longitude: float
    country_id: int
    is_active: bool  # the City; one that the project has hidden stays hidden


class OwnRows:
    """Shared by threads: complete once made, and never changed."""

    def __init__(self, using: str | None = None) -> None:
        self.places: dict[int, OwnRow] = {}
        self.spellings: dict[int, list[str]] = defaultdict(list)  # the plain forms
        self.cities: dict[int, CityPoint] = {}
        if using is not None:
            self._load(using)

    def _load(self, using: str) -> None:
        from ..models import Place, PlaceName

        rows = Place.objects.using(using).filter(source=SOURCE, is_active=True).order_by("id")
        for city_id, city_is_active, *row in rows.values_list("city_id", "city__is_active", *OwnRow._fields):
            place = OwnRow(*row)
            if city_id is None:
                self.places[place.id] = place
            else:
                self.cities[city_id] = CityPoint(place.latitude, place.longitude, place.country_id, city_is_active)
        names = PlaceName.objects.using(using).filter(place__source=SOURCE, place__is_active=True).order_by("id")
        for place_id, plain in names.values_list("place_id", "plain"):
            self.spellings[place_id].append(plain)


#: What a project without its own places has.
NO_ROWS = OwnRows()


def own_places_path() -> str | None:
    return getattr(getattr(get_current_config(), "geo", None), "own_places", None)


def own_rows() -> OwnRows:
    from .wide_names import kept_own_rows

    return kept_own_rows() if own_places_path() else NO_ROWS


def city_points(own: OwnRows | None = None) -> Callable[[int, float, float], tuple[float, float]]:
    """Where a City stands, given its id and the point of its row: at the point that the project has put right, else at that of the row."""
    cities = (own or own_rows()).cities

    def point(city_id: int, latitude: float, longitude: float) -> tuple[float, float]:
        corrected = cities.get(city_id)
        return (corrected.latitude, corrected.longitude) if corrected else (latitude, longitude)

    return point


__all__ = ["SOURCE", "NO_ROWS", "CityPoint", "OwnRow", "OwnRows", "city_points", "own_places_path", "own_rows"]
