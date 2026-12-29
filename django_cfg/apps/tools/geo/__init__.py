"""
Geographic data app for django-cfg.

Provides models, fields, widgets, and services for handling countries, states, and cities.

Quick Start:
    # In your model
    from django_cfg.apps.tools.geo import CountryField, CityField

    class Location(models.Model):
        country = CountryField()
        city = CityField()

    # Access data
    location = Location.objects.first()
    print(location.country)          # "KR"
    print(location.country_display)  # "South Korea"
    print(location.country_emoji)    # "🇰🇷"

    print(location.city)              # 1835848
    print(location.city_display)      # "Seoul, KR"
    print(location.city_coordinates)  # (37.566, 126.9784)

Features:
    - 250+ countries with ISO codes, currencies, flags
    - 5000+ states/provinces
    - 150,000+ cities with coordinates
    - Proximity search (find nearby cities)
    - Select2-compatible AJAX widgets
    - Stock admin integration

Management Commands:
    python manage.py geo_populate  # Load initial data
    python manage.py geo_populate --source geonames --check  # Places of GeoConfig(sources=[...]); --apply writes
    python manage.py geo_populate --source own --check  # Places of GeoConfig(own_places="..."); --apply writes

    python manage.py geo_map  # What waits for the outside map of GeoConfig(map=...) and what it answered

Configuration (in settings.py):
    DJANGO_CFG = {
        "geo": {
            "enabled": True,
            "auto_populate": True,  # Auto-load data on startup
        }
    }
"""

from django_cfg.models.django.geo import OwnPlace

from .apps import GeoAppConfig
from .fields import CityField, CountryField, LocationField

# Lazy imports for models (to avoid AppRegistryNotReady)
# Models should be imported after Django apps are loaded
# Use: from django_cfg.apps.tools.geo.models import Country, State, City

from .services import (
    CityDTO,
    CountryDTO,
    GeoDatabase,
    GeoSearchService,
    Located,
    LocationDTO,
    NearbyResult,
    PlaceDTO,
    PointCheck,
    Resolution,
    StateDTO,
    answers,
    check,
    check_many,
    coordinates_to_string,
    distance,
    find_nearby,
    format_location,
    geo_attribution,
    get_geo_db,
    get_search_service,
    locate,
    locate_later,
    parse_coordinates,
    resolve,
    resolve_location,
    resolve_many,
    validate_coordinates,
)
from .widgets import CitySelectWidget, CountrySelectWidget, GeoAutocompleteWidget, LocationFieldWidget


def __getattr__(name: str):
    """Lazy import for models to avoid AppRegistryNotReady."""
    if name in ("Country", "State", "City", "Place", "PlaceName", "MapAnswer", "MapRequest"):
        from . import models
        return getattr(models, name)
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")

__all__ = [
    # App config
    "GeoAppConfig",
    # Models
    "Country",
    "State",
    "City",
    "Place",
    "PlaceName",
    "MapAnswer",
    "MapRequest",
    # Fields
    "CountryField",
    "CityField",
    "LocationField",
    # Widgets
    "GeoAutocompleteWidget",
    "CountrySelectWidget",
    "CitySelectWidget",
    # DTOs
    "CountryDTO",
    "StateDTO",
    "CityDTO",
    "LocationDTO",
    "NearbyResult",
    "PlaceDTO",
    "Resolution",
    # Which place an address names
    "resolve",
    "resolve_many",
    # The point of an address, from the tables or the outside map
    "locate",
    "locate_later",
    "answers",
    "Located",
    # Whether a point fits its address
    "check",
    "check_many",
    "PointCheck",
    # An entry of GeoConfig(own_places=...)
    "OwnPlace",
    # Credit line of the sources
    "geo_attribution",
    # Database service
    "GeoDatabase",
    "get_geo_db",
    # Search service
    "GeoSearchService",
    "get_search_service",
    "find_nearby",
    "distance",
    # Utils
    "format_location",
    "resolve_location",
    "parse_coordinates",
    "validate_coordinates",
    "coordinates_to_string",
]
