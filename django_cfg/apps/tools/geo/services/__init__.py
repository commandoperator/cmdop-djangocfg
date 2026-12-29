"""
Geo services module.

Provides database access, DTOs, search, and utility functions for geographic data.
"""

from .addresses import resolve, resolve_many
from .attribution import geo_attribution
from .database import GeoDatabase, get_geo_db
from .schemas import (
    CityDTO,
    CountryDTO,
    Located,
    LocationDTO,
    NearbyResult,
    PlaceDTO,
    PointCheck,
    Resolution,
    StateDTO,
    # Geocoding DTOs
    AddressComponents,
    GeocodingResult,
    ReverseGeocodingResult,
    AutocompleteResult,
)
from .geocoding import GeocodingService, get_geocoding_service
from .locating import answers, locate, locate_later
from .points import check, check_many
from .validation import (
    GeocodeValidation,
    GeocodeValidator,
    ValidationStatus,
    get_geocode_validator,
)
from .search import (
    GeoSearchService,
    distance,
    find_nearby,
    get_search_service,
)
from .utils import (
    coordinates_to_string,
    format_location,
    parse_coordinates,
    resolve_city_from_coordinates,
    resolve_location,
    validate_coordinates,
)
from .postgis import (
    calculate_distance_postgis,
    get_cities_in_bbox,
    get_nearby_cities_postgis,
    get_nearest_city_postgis,
    is_postgis_available,
    populate_location_field,
)

__all__ = [
    # Addresses
    "resolve",
    "resolve_many",
    "PlaceDTO",
    "Resolution",
    # The point of an address, from the tables or the outside map
    "locate",
    "locate_later",
    "answers",
    "Located",
    # Whether a point fits its address
    "check",
    "check_many",
    "PointCheck",
    # Credit line of the sources
    "geo_attribution",
    # Database
    "GeoDatabase",
    "get_geo_db",
    # DTOs
    "CountryDTO",
    "StateDTO",
    "CityDTO",
    "LocationDTO",
    "NearbyResult",
    # Geocoding DTOs
    "AddressComponents",
    "GeocodingResult",
    "ReverseGeocodingResult",
    "AutocompleteResult",
    # Geocoding Service
    "GeocodingService",
    "get_geocoding_service",
    # Geocode validation
    "ValidationStatus",
    "GeocodeValidation",
    "GeocodeValidator",
    "get_geocode_validator",
    # Search
    "GeoSearchService",
    "get_search_service",
    "find_nearby",
    "distance",
    # Utils
    "format_location",
    "resolve_location",
    "resolve_city_from_coordinates",
    "parse_coordinates",
    "validate_coordinates",
    "coordinates_to_string",
    # PostGIS
    "is_postgis_available",
    "get_nearby_cities_postgis",
    "get_cities_in_bbox",
    "get_nearest_city_postgis",
    "calculate_distance_postgis",
    "populate_location_field",
]
