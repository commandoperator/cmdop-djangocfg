"""
Pydantic DTOs for geographic data.

Data transfer objects for type-safe geographic data handling.
"""

from typing import Any, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, computed_field


class CountryDTO(BaseModel):
    """Country data transfer object."""

    model_config = ConfigDict(from_attributes=True, frozen=True)

    id: int
    name: str
    iso2: str
    iso3: Optional[str] = None
    numeric_code: Optional[str] = None
    phonecode: Optional[str] = None
    capital: Optional[str] = None
    currency: Optional[str] = None
    currency_name: Optional[str] = None
    currency_symbol: Optional[str] = None
    tld: Optional[str] = None
    native: Optional[str] = None
    region: Optional[str] = None
    subregion: Optional[str] = None
    nationality: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    emoji: Optional[str] = None
    timezones: Optional[List[Any]] = None

    @computed_field
    @property
    def display_name(self) -> str:
        """Format: 'South Korea (KR)'"""
        return f"{self.name} ({self.iso2})" if self.iso2 else self.name

    @computed_field
    @property
    def coordinates(self) -> Optional[tuple[float, float]]:
        """Return (latitude, longitude) tuple or None."""
        if self.latitude is not None and self.longitude is not None:
            return (self.latitude, self.longitude)
        return None


class StateDTO(BaseModel):
    """State/Province data transfer object."""

    model_config = ConfigDict(from_attributes=True, frozen=True)

    id: int
    name: str
    country_id: int
    iso2: Optional[str] = None
    type: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None

    # Populated from relation
    country_iso2: Optional[str] = None

    @computed_field
    @property
    def display_name(self) -> str:
        """Format: 'California, US'"""
        if self.country_iso2:
            return f"{self.name}, {self.country_iso2}"
        return self.name


class CityDTO(BaseModel):
    """City data transfer object."""

    model_config = ConfigDict(from_attributes=True, frozen=True)

    id: int
    name: str
    state_id: Optional[int] = None
    country_id: int
    latitude: float
    longitude: float

    # Populated from relations
    state_iso2: Optional[str] = None
    country_iso2: Optional[str] = None

    @computed_field
    @property
    def display_name(self) -> str:
        """Format: 'Seoul, 11, KR' or 'Singapore, SG'"""
        parts = [self.name]
        if self.state_iso2:
            parts.append(self.state_iso2)
        if self.country_iso2:
            parts.append(self.country_iso2)
        return ", ".join(parts)

    @computed_field
    @property
    def coordinates(self) -> tuple[float, float]:
        """Return (latitude, longitude) tuple."""
        return (self.latitude, self.longitude)


class PlaceDTO(BaseModel):
    """A place that an address names.

    The middle of a province, of an island and of an "area" (a place of the project's own) says where it is, and is no point to draw a home at.
    """

    model_config = ConfigDict(frozen=True)

    table: str  # "city", "state", "country" or "place": together with `id` it says which row this is; `kind` is for people
    id: int
    name: str
    kind: str  # "town", "province", "country", and of the table Place also "village", "island", "beach" and the rest of its kinds
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    radius_km: Optional[float] = None  # the circle that holds all of it: only of the project's own places
    parents: tuple["PlaceDTO", ...] = ()  # from narrow to wide, the country last


class Resolution(BaseModel):
    """What ``resolve`` read in an address.

    When the place is a province although a town has its name too ("Unknown village, Puntarenas"), that town stands first in
    ``candidates``, with ``status`` "exact" and ``reason`` "province_only". It is a town to name, not a point to draw a home
    at: the home can be far from it. Neither is the point of the province, which is its middle.
    """

    model_config = ConfigDict(frozen=True)

    status: Literal["exact", "one_of_several", "none"]
    reason: Literal["named", "province_only", "namesakes_far_apart", "several_names", "country_only", "nothing_named", "unknown_country"]
    place: Optional[PlaceDTO] = None  # only when exact
    candidates: tuple[PlaceDTO, ...] = ()  # when one of several, and for "province_only" as above
    part: Optional[str] = None  # the words of the address that named it
    rest: tuple[str, ...] = ()  # the parts that name neither the place nor what it lies in: a street, a village or a regency that is no answer


class PointCheck(BaseModel):
    """What ``check`` says of a point and an address.

    ``far`` says that the two contradict each other, not which of them is wrong. ``near_wider`` says that the point is far from
    ``place`` and near a wider place that the address names too, ``near``: often a village that is not known, with a known namesake.
    """

    model_config = ConfigDict(frozen=True)

    verdict: Literal["fits", "near_wider", "far", "unknown", "invalid"]
    reason: Literal[
        "near_place", "in_province", "on_island", "in_country",  # fits
        "far_from_place", "far_from_province", "off_island", "far_from_country",  # far, and near_wider
        "nothing_named", "unknown_country", "no_town_known",  # unknown
        "one_of_many_streets",  # unknown, only from the map: the address names no town, and several streets there are called so
        "no_number", "out_of_range", "null_island",  # invalid
    ]
    km: Optional[float] = None  # from the point to `place`: of a country to its nearest town, of a province and of an island whose places are known to the nearest of them; of a place with a circle to its rim, 0 inside
    place: Optional[PlaceDTO] = None  # what the point was measured against
    near: Optional[PlaceDTO] = None  # only for "near_wider"
    other_country: Optional[str] = None  # ISO code, when the nearest town of all, at most 150 km off, lies in another country


class Located(BaseModel):
    """What ``locate`` and ``answers`` say of an address.

    ``failed``, ``later`` and ``off`` say nothing about the address: whoever keeps misses keeps only ``not_found``. Look at ``precision``
    and ``verdict`` before a point is used: a ``place`` is the middle of a town, a province or an area and no point to draw a home at, and
    ``far`` says that the point contradicts the address, and ``unknown`` with ``one_of_many_streets`` that it is one street of several.
    """

    model_config = ConfigDict(frozen=True)

    status: Literal[
        "found",
        "not_found",  # the map was asked and knows nothing; of a `wanted` precision: nothing so narrow
        "failed",  # the map was down or shut us out; the queue asks again by itself
        "later",  # it waits in the queue
        "off",  # nobody asks: no map in GeoConfig, switched off in the admin, or no cache that all processes share
        "unknown",  # only from `answers`: nobody has put this key into the queue
    ]
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    precision: Optional[Literal["building", "street", "place"]] = None  # what the map found, not what was asked
    source: Optional[str] = None  # "local", "nominatim", "photon"
    display_name: Optional[str] = None
    verdict: Optional[Literal["fits", "near_wider", "far", "unknown", "invalid"]] = None  # as in PointCheck, with its reason and km
    reason: Optional[str] = None
    km: Optional[float] = None


class LocationDTO(BaseModel):
    """Composite location with all resolved data."""

    model_config = ConfigDict(from_attributes=True, frozen=True)

    city: Optional[CityDTO] = None
    state: Optional[StateDTO] = None
    country: Optional[CountryDTO] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None

    @computed_field
    @property
    def display_name(self) -> str:
        """Format: 'Seoul, Seoul, South Korea'"""
        parts = []
        if self.city:
            parts.append(self.city.name)
        if self.state:
            parts.append(self.state.name)
        if self.country:
            parts.append(self.country.name)
        return ", ".join(parts) if parts else "Unknown"

    @computed_field
    @property
    def coordinates(self) -> Optional[tuple[float, float]]:
        """Return (latitude, longitude) tuple or None."""
        if self.latitude is not None and self.longitude is not None:
            return (self.latitude, self.longitude)
        return None


class NearbyResult(BaseModel):
    """Result from proximity search."""

    model_config = ConfigDict(frozen=True)

    city: CityDTO
    distance_km: float

    @computed_field
    @property
    def display_name(self) -> str:
        """Format: 'Seoul, 11, KR (5.2 km)'"""
        return f"{self.city.display_name} ({self.distance_km:.1f} km)"


# ╔══════════════════════════════════════════════════════════════════════════╗
# ║                         GEOCODING DTOs                                    ║
# ╚══════════════════════════════════════════════════════════════════════════╝


class AddressComponents(BaseModel):
    """Parsed address components from geocoding."""

    model_config = ConfigDict(frozen=True)

    house_number: Optional[str] = None
    street: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    country: Optional[str] = None
    country_code: Optional[str] = None
    postal_code: Optional[str] = None


class GeocodingResult(BaseModel):
    """Result from geocoding an address to coordinates."""

    model_config = ConfigDict(frozen=True)

    latitude: float
    longitude: float
    display_name: str
    address: AddressComponents
    confidence: float = 1.0  # 0-1 score
    source: str = "nominatim"  # 'nominatim', 'photon', 'local', 'cache'

    # Sanity check against reference geography. Defaults keep old callers working.
    # 'valid' | 'suspect' | 'invalid' | 'unverified' — see services/validation.py
    validation_status: str = "unverified"
    validation_reason: Optional[str] = None
    # km to nearest known reference place; None when the check abstained
    validation_distance_km: Optional[float] = None

    @computed_field
    @property
    def coordinates(self) -> tuple[float, float]:
        """Return (latitude, longitude) tuple."""
        return (self.latitude, self.longitude)

    @computed_field
    @property
    def is_suspect(self) -> bool:
        """True when validation says the point should not be trusted."""
        return self.validation_status in ("suspect", "invalid")


class ReverseGeocodingResult(BaseModel):
    """Result from reverse geocoding coordinates to address."""

    model_config = ConfigDict(frozen=True)

    display_name: str
    address: AddressComponents
    city_id: Optional[int] = None  # Matched local city if found
    city_name: Optional[str] = None
    distance_to_city_center: Optional[float] = None  # km
    source: str = "nominatim"


class AutocompleteResult(BaseModel):
    """Autocomplete suggestion for address search."""

    model_config = ConfigDict(frozen=True)

    text: str
    place_id: str
    latitude: float
    longitude: float
    type: str = "address"  # 'city', 'address', 'poi'


__all__ = [
    "CountryDTO",
    "StateDTO",
    "CityDTO",
    "LocationDTO",
    "NearbyResult",
    "Located",
    # Geocoding
    "AddressComponents",
    "GeocodingResult",
    "ReverseGeocodingResult",
    "AutocompleteResult",
]
