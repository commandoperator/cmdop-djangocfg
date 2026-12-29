"""
Geo configuration model.
"""

from typing import Dict, List, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

PlaceKind = Literal["island", "town", "village", "district", "resort", "marina", "beach", "bay"]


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


__all__ = ["GeoConfig", "GeoNames"]
