"""
What the outside maps are asked and how their answers are read: Nominatim and Photon.

Only `map_pace.ask` calls this, and tests: a request that goes past it is one that nobody counts.
"""

from __future__ import annotations

from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any, NamedTuple

import httpx

from django_cfg.core import egress
from django_cfg.core.state import get_current_config
from django_cfg.core.utils.display_name import slugify_name
from django_cfg.models.django.geo import OutsideMap

from .database import plain_name
from .schemas import AddressComponents, AutocompleteResult

BUILDING, STREET, PLACE = "building", "street", "place"
#: Things with a house of their own. A park, a beach or a marina has none: its point is a middle.
_WITH_A_HOUSE = frozenset({"amenity", "craft", "healthcare", "office", "shop", "tourism"})
#: Nominatim's rank of a single house or thing; streets have 26 and 27, all that is wider less.
_HOUSE_RANK = 30


class MapFailed(Exception):
    """No answer, or none that can be read. It says nothing about the address."""


class MapRefused(MapFailed):
    """403 or 429: the map wants no more requests from us."""

    def __init__(self, status: int, retry_after: float | None) -> None:
        super().__init__(f"HTTP {status}")
        self.retry_after = retry_after


class MapPoint(NamedTuple):
    latitude: float
    longitude: float
    display_name: str
    address: AddressComponents
    precision: str
    namesakes: tuple[tuple[float, float], ...] = ()  # of a street: where the other streets of its name lie that the same answer gave


#: One request gives so many answers; more of them cost the map nothing.
_ANSWERS = 5


def _with_namesakes(points: list[MapPoint]) -> MapPoint | None:
    """The first point, and of a street or a house in one the other streets called the same."""
    if not points:
        return None
    first = points[0]
    street = plain_name(first.address.street or "")
    if first.precision == PLACE or not street:
        return first
    return first._replace(namesakes=tuple(
        (one.latitude, one.longitude) for one in points[1:] if one.precision != PLACE and plain_name(one.address.street or "") == street
    ))


def user_agent(one: OutsideMap) -> str:
    project = slugify_name(getattr(get_current_config(), "project_name", "") or "", fallback="django_project")
    contact = getattr(one, "contact", None)
    return f"{project} (+{contact}) django-cfg" if contact else f"{project} django-cfg"


def search(one: OutsideMap, text: str, country: str, only_there: bool, timeout: float) -> MapPoint | None:
    """The point for `text`. `only_there`: in the country with this code and nowhere else."""
    if one.source == "nominatim":
        params = {"q": text, "format": "jsonv2", "addressdetails": 1, "limit": _ANSWERS}
        if country and only_there:
            params["countrycodes"] = country.lower()
        return _with_namesakes(_read(lambda found: [_of_nominatim(row) for row in found], _get(one, "/search", params, timeout)))
    # Photon is not told the country, so the first answer that lies in it counts.
    found = _read(_of_photon, _get(one, "/api/", {"q": text, "limit": _ANSWERS, "lang": "en"}, timeout))
    return _with_namesakes([point for point in found if not (country and only_there) or (point.address.country_code or country) == country])


def reverse(one: OutsideMap, latitude: float, longitude: float, timeout: float) -> MapPoint | None:
    """What lies at a point."""
    if one.source == "nominatim":
        params = {"lat": latitude, "lon": longitude, "format": "jsonv2", "addressdetails": 1}
        return _read(lambda found: None if "error" in found else _of_nominatim(found), _get(one, "/reverse", params, timeout))
    found = _read(_of_photon, _get(one, "/reverse", {"lat": latitude, "lon": longitude, "lang": "en"}, timeout))
    return found[0] if found else None


def suggest(one: OutsideMap, query: str, limit: int, lang: str, timeout: float) -> list[AutocompleteResult]:
    """Suggestions while somebody types. From Photon only: the public Nominatim forbids them."""
    return _read(lambda found: [_suggestion(*feature) for feature in _features(found)], _get(one, "/api/", {"q": query, "limit": limit, "lang": lang}, timeout))


def _get(one: OutsideMap, path: str, params: dict[str, Any], timeout: float) -> Any:
    try:
        with httpx.Client(timeout=timeout, headers={"User-Agent": user_agent(one)}, **egress.httpx_kwargs(one.url)) as client:
            response = client.get(f"{one.url}{path}", params=params)
    except (httpx.HTTPError, httpx.InvalidURL) as error:
        raise MapFailed(type(error).__name__) from error
    if response.status_code in (403, 429):
        raise MapRefused(response.status_code, _seconds(response.headers.get("Retry-After")))
    if response.status_code != 200:
        raise MapFailed(f"HTTP {response.status_code}")
    return _read(lambda _: response.json(), None)


def _read(how, data):
    try:
        return how(data)
    except (ArithmeticError, AttributeError, LookupError, TypeError, ValueError) as error:
        raise MapFailed(f"an answer that cannot be read ({type(error).__name__})") from error


def _seconds(retry_after: str | None) -> float | None:
    """Retry-After is a number of seconds or a date."""
    if not retry_after:
        return None
    try:
        return max(0.0, float(int(retry_after)))
    except ValueError:
        pass
    try:
        at = parsedate_to_datetime(retry_after)
    except ValueError:
        return None
    return max(0.0, (at.replace(tzinfo=at.tzinfo or timezone.utc) - datetime.now(timezone.utc)).total_seconds())


def _of_nominatim(row: dict) -> MapPoint:
    said = row.get("address") or {}
    address = AddressComponents(
        house_number=said.get("house_number"),
        street=said.get("road") or said.get("street"),
        city=said.get("city") or said.get("town") or said.get("village"),
        state=said.get("state") or said.get("province"),
        country=said.get("country"),
        country_code=(said.get("country_code") or "").upper() or None,
        postal_code=said.get("postcode"),
    )
    is_a_house = (row.get("place_rank") or 0) >= _HOUSE_RANK
    precision = _precision(row.get("category"), row.get("addresstype") or row.get("type"), is_a_house, address.house_number)
    return MapPoint(float(row["lat"]), float(row["lon"]), row.get("display_name") or "", address, precision)


def _of_photon(data: dict) -> list[MapPoint]:
    points = []
    for said, latitude, longitude in _features(data):
        kind = said.get("type")
        address = AddressComponents(
            house_number=said.get("housenumber"),
            street=said.get("street") or (said.get("name") if kind == "street" else None),
            city=said.get("city") or (said.get("name") if kind == "city" else None),
            state=said.get("state"),
            country=said.get("country"),
            country_code=(said.get("countrycode") or "").upper() or None,
            postal_code=said.get("postcode"),
        )
        category = "highway" if kind == "street" else said.get("osm_key")
        precision = _precision(category, said.get("osm_value"), kind == "house", address.house_number)
        points.append(MapPoint(latitude, longitude, _in_words(said), address, precision))
    return points


def _precision(category: str | None, kind: str | None, is_a_house: bool, house_number: str | None) -> str:
    """How narrow the thing is that the map found. In doubt the wider word."""
    if house_number or category == "building" or (category == "place" and kind == "house") or (category in _WITH_A_HOUSE and is_a_house):
        return BUILDING
    return STREET if category == "highway" else PLACE


def _features(data: dict):
    for feature in data.get("features", []):
        coordinates = (feature.get("geometry") or {}).get("coordinates") or []
        if len(coordinates) >= 2:
            yield feature.get("properties") or {}, float(coordinates[1]), float(coordinates[0])  # GeoJSON has the longitude first


def _in_words(said: dict) -> str:
    name, city = said.get("name"), said.get("city")
    parts = [name, city if city != name else None, said.get("state"), said.get("country")]
    return ", ".join(part for part in parts if part) or "Unknown"


def _suggestion(said: dict, latitude: float, longitude: float) -> AutocompleteResult:
    is_a_town = (said.get("osm_value") or said.get("type")) in ("city", "town", "village")
    return AutocompleteResult(
        text=_in_words(said), place_id=f"photon:{said.get('osm_id', '')}", latitude=latitude, longitude=longitude, type="city" if is_a_town else "address",
    )


__all__ = ["BUILDING", "STREET", "PLACE", "MapFailed", "MapPoint", "MapRefused", "reverse", "search", "suggest", "user_agent"]
