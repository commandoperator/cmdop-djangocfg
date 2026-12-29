"""The credit line that the licences of the loaded data ask for."""

from __future__ import annotations

from .places import SOURCE as GEONAMES

_DATASET = (
    "Countries States Cities Database (https://github.com/dr5hn/countries-states-cities-database), "
    "ODbL 1.0 (https://opendatacommons.org/licenses/odbl/1-0/)"
)
_GEONAMES = "GeoNames (https://www.geonames.org), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), adapted"
_OPENSTREETMAP = "OpenStreetMap contributors (https://www.openstreetmap.org/copyright), ODbL 1.0"


def geo_attribution() -> str:
    """
    For the page of a site that names its sources: "Place data: ...", empty when nothing is loaded.

    It goes by the rows in the database and not by the config: what is stored is what is shown.
    """
    from ..models import Country, MapAnswer, Place

    sources = []
    if Country.objects.exists():
        sources.append(_DATASET)
    if Place.objects.filter(source=GEONAMES).exists():
        sources.append(_GEONAMES)
    if MapAnswer.objects.filter(status="found").exists():
        sources.append(_OPENSTREETMAP)
    return f"Place data: {'; '.join(sources)}." if sources else ""


__all__ = ["geo_attribution"]
