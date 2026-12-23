"""Say it when the cities in the database stand somewhere else than in the installed data."""

from django.core.checks import Tags, Warning, register
from django.db import DatabaseError, router


@register(Tags.database)
def check_cities_are_in_place(app_configs=None, databases=None, **kwargs):
    from .models import City
    from .services.comparison import Kind
    from .services.loader import GeoDataLoader

    if router.db_for_read(City) not in (databases or ()):
        return []
    try:
        moved = GeoDataLoader().compare().total()[Kind.MOVED]
    except DatabaseError:
        return []  # Before the first migration there is no table yet.
    if not moved:
        return []
    return [Warning(
        f"{moved} cities in the database stand more than 1 km from where the installed Geo data has them.",
        hint=(
            "The table was filled from an older export. `manage.py geo_populate --check` shows the difference per country; "
            "`--force` puts them right and leaves hidden places hidden. Moved on purpose? Silence cfg_geo.W001."
        ),
        id="cfg_geo.W001",
    )]
