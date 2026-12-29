"""
Geo configuration model.
"""

from typing import Dict, List, Literal, Optional, Self

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator

PlaceKind = Literal["island", "town", "village", "district", "resort", "marina", "beach", "bay"]
#: "area" is a part of the land that people call so and no source knows. It answers by itself, a "district" only with its town.
OwnPlaceKind = Literal[PlaceKind, "area"]


def _country_codes(value: List[str], where: str) -> List[str]:
    """Trim whitespace, uppercase two-letter codes and preserve their first occurrence."""
    normalized: List[str] = []
    for raw in value:
        code = str(raw).strip().upper()
        if len(code) != 2 or not (code.isascii() and code.isalpha()):
            raise ValueError(
                f"{where} expects 2-letter ISO2 codes; got {raw!r}. "
                "Use 'BB' for Barbados, not a country name."
            )
        if code not in normalized:
            normalized.append(code)
    return normalized


class GeoNames(BaseModel):
    """
    Places and other spellings from GeoNames (geonames.org, CC BY 4.0: a page that uses them shows ``geo_attribution()``).

    Loaded only by ``manage.py geo_populate --source geonames``, never when a server starts.

    Example:
        ```python
        # Two countries whole, and two provinces of a third one.
        GeoNames(countries=["DO", "VI"], states={"MX": ["Quintana Roo", "Yucatán"]})
        ```
    """

    model_config = ConfigDict(extra="forbid")

    countries: List[str] = Field(
        default_factory=list,
        description="ISO2 codes of the countries to load whole.",
    )

    states: Dict[str, List[str]] = Field(
        default_factory=dict,
        description=(
            "Countries of which only some provinces are loaded: the ISO2 code and the names of the provinces, "
            "by any spelling. A large country has hundreds of thousands of places."
        ),
    )

    kinds: List[PlaceKind] = Field(
        default_factory=lambda: ["island", "town", "village", "resort", "marina", "beach", "bay"],
        min_length=1,
        description=(
            "What to load. 'district' (parts of a town) is left out by default: good in some countries, badly placed in others."
        ),
    )

    @field_validator("countries")
    @classmethod
    def _validate_countries(cls, value: List[str]) -> List[str]:
        return _country_codes(value, "GeoNames.countries")

    @field_validator("states")
    @classmethod
    def _validate_states(cls, value: Dict[str, List[str]]) -> Dict[str, List[str]]:
        bounded: Dict[str, List[str]] = {}
        for raw, names in value.items():
            [code] = _country_codes([raw], "GeoNames.states")
            names = [name.strip() for name in names if name.strip()]
            if not names:
                raise ValueError(f"GeoNames.states[{code!r}] names no province. Put the country into `countries` to load it whole.")
            if code in bounded:
                raise ValueError(f"GeoNames.states names {code} twice.")
            bounded[code] = names
        return bounded

    @model_validator(mode="after")
    def _validate_selection(self) -> Self:
        if both := set(self.countries) & set(self.states):
            raise ValueError(f"GeoNames: {', '.join(sorted(both))} is in `countries` (whole) and in `states` (in part). Choose one.")
        if not self.all_countries:
            raise ValueError("GeoNames needs `countries` or `states`: nothing is loaded for the whole world.")
        return self

    @property
    def all_countries(self) -> List[str]:
        """Those loaded whole and those loaded in part."""
        return [*self.countries, *self.states]


class OwnPlace(BaseModel):
    """
    A place that the project itself knows: an area that the market named, an island that is no province, a resort. Or, with ``city=``,
    the right point of a ``City`` that the installed dataset has wrong.

    Written in a list in the project's code, named by ``GeoConfig(own_places="myproject.geo_places.PLACES")`` and loaded by
    ``manage.py geo_populate --source own --apply``. The first word is the key: the name may change, the row in the table stays.
    The middle of an area is no point to draw a home at, like the middle of a province.

    Example:
        ```python
        PLACES = [
            OwnPlace("gold-coast", "Gold Coast", kind="area", country="BB", state="Saint James", latitude=13.2, longitude=-59.64, radius_km=6, names=["The Gold Coast"]),
            OwnPlace("sandy-bay", "Sandy Bay", kind="resort", country="BB", state="Saint James", latitude=13.21, longitude=-59.64, parent="gold-coast"),
            OwnPlace("our-town", city=123456, latitude=13.1, longitude=-59.6),  # this City stands here
        ]
        ```
    """

    model_config = ConfigDict(extra="forbid", frozen=True, allow_inf_nan=False)

    key: str = Field(max_length=40, pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]*$", description="Names the row for ever. Letters, digits, '-', '_' and '.'.")
    name: Optional[str] = Field(default=None, max_length=200, description="As people read it. Not with `city`, which has its name.")
    kind: Optional[OwnPlaceKind] = Field(default=None, description="'area' and 'island' need `radius_km`. Not with `city`.")
    country: Optional[str] = Field(default=None, description="ISO2 code. With `city` it may be left out; when it is there, the city must lie in it.")
    state: Optional[str] = Field(default=None, description="The province, by any spelling. Without it, that of `parent`; without both, an address that names a province does not find the place.")
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    radius_km: Optional[float] = Field(default=None, gt=0, le=1000, description="The circle that holds all of it.")
    names: List[str] = Field(default_factory=list, description="Other spellings, misspellings too. Each is compared with a whole part of an address.")
    parent: Optional[str] = Field(default=None, description="The key of the place in this list that it lies in.")
    city: Optional[int] = Field(default=None, description="The id of a `City`: it stands at this point.")

    def __init__(self, key: str, name: Optional[str] = None, **fields) -> None:
        try:
            super().__init__(key=key, name=name, **fields)
        except ValidationError as error:  # which of forty it is
            raise ValidationError.from_exception_data(f"OwnPlace({key!r})", error.errors()) from None

    @field_validator("country")
    @classmethod
    def _validate_country(cls, value: Optional[str]) -> Optional[str]:
        return value if value is None else _country_codes([value], "OwnPlace.country")[0]

    @model_validator(mode="after")
    def _validate_fields(self) -> Self:
        if self.latitude == self.longitude == 0:
            raise ValueError("latitude and longitude are 0: that is a point nobody has set.")
        if self.city is not None:
            if given := [field for field in ("name", "kind", "state", "radius_km", "names", "parent") if getattr(self, field)]:
                raise ValueError(f"`city` corrects the point of a City and nothing else: leave out {', '.join(given)}.")
            return self
        if missing := [field for field in ("name", "kind", "country") if not getattr(self, field)]:
            raise ValueError(f"needs {', '.join(missing)} (or `city`, to correct the point of a City).")
        if self.kind in ("area", "island") and self.radius_km is None:
            raise ValueError(f"an {self.kind} needs `radius_km`: a point does not say how wide it is.")
        for name in (self.name, *self.names):
            if "," in name or not any(char.isalnum() for char in name):
                raise ValueError(f"{name!r} is never found: a name is compared with one part of an address, between two commas.")
            if len(name) > 200:
                raise ValueError(f"a name is longer than 200 letters: {name[:40]!r}...")
        return self


class GeoConfig(BaseModel):
    """
    Geo app configuration for geographic data (countries, states, cities).

    The Django ORM imports the installed Countries States Cities Database
    snapshot. Both the startup hook and management command work offline.

    Example:
        ```python
        from django_cfg import DjangoConfig, GeoConfig

        class MyConfig(DjangoConfig):
            # Whole dataset.
            geo = GeoConfig()

            # Only the markets this project serves — a few hundred rows
            # instead of ~150,000 cities.
            geo = GeoConfig(countries=["BB", "BS", "KY", "LC", "TC"])

            # Villages, islands, beaches and other spellings beside them.
            geo = GeoConfig(countries=["BB", "BS"], sources=[GeoNames(countries=["BB", "BS"])])

            # The project's own places, a list of OwnPlace(...) in its code.
            geo = GeoConfig(own_places="myproject.geo_places.PLACES")
        ```
    """

    model_config = ConfigDict(extra="forbid")

    enabled: bool = Field(
        default=True,
        description="Enable geo app (auto-adds to INSTALLED_APPS)"
    )

    database: str = Field(
        default="default",
        description=(
            "DATABASES alias where cfg_geo tables live. Set to a non-default "
            "alias if your project's domain models (vehicles, listings, etc.) "
            "live in a secondary DB and you want JOINs or co-located queries. "
            "Non-default values are auto-registered in DATABASE_ROUTING_RULES."
        )
    )

    countries: List[str] = Field(
        default_factory=list,
        description=(
            "ISO2 codes to populate, e.g. ['BB', 'BS', 'KY']. Empty means the "
            "whole dataset (250 countries, 5k states, 150k cities). Most "
            "projects serve a handful of markets and have no use for the rest: "
            "restricting the load keeps the tables small, the import fast, and "
            "reverse-geocoding confined to real coverage. States and cities "
            "are filtered to the selected countries automatically."
        ),
    )

    sources: List[GeoNames] = Field(
        default_factory=list,
        max_length=1,
        description=(
            "Where places beyond countries, states and cities come from. Empty: the two tables for them stay empty and nobody reads them. "
            "A source is loaded by `manage.py geo_populate --source geonames`, never at startup."
        ),
    )

    own_places: Optional[str] = Field(
        default=None,
        pattern=r"^[^\W\d]\w*(\.[^\W\d]\w*)+$",
        description=(
            "Dotted path of a list of OwnPlace(...) in the project's code. The list is read by `manage.py geo_populate --source own` and by "
            "the system check, never when the settings are read; what `resolve` and `check` know is what that command has written."
        ),
    )

    auto_populate: bool = Field(
        default=True,
        description="Auto-populate geo data on startup if empty"
    )

    @field_validator("countries")
    @classmethod
    def _validate_countries(cls, value: List[str]) -> List[str]:
        return _country_codes(value, "GeoConfig.countries")

    @model_validator(mode="after")
    def _validate_sources(self) -> Self:
        for source in self.sources:
            missing = [code for code in source.all_countries if self.countries and code not in self.countries]
            if missing:
                raise ValueError(f"GeoConfig.sources names {', '.join(missing)}, which GeoConfig.countries leaves out. Add it there too.")
        return self

    use_postgis: bool = Field(
        default=False,
        description="Use PostGIS for spatial queries (requires PostGIS extension)"
    )


__all__ = ["GeoConfig", "GeoNames", "OwnPlace"]
