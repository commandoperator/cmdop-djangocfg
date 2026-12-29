"""Say it when the cities in the database stand somewhere else than in the installed data, and when the project's own list of places is wrong."""

from django.core.checks import Error, Tags, Warning, register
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


@register("cfg_geo")
def check_own_places_agree(app_configs=None, **kwargs):
    """What the list says by itself; the only place where a running project reads it."""
    from .services.own_places import OwnPlacesError, read_list
    from .services.own_rows import own_places_path

    if not (path := own_places_path()):
        return []
    try:
        read_list(path)
    except OwnPlacesError as error:
        return [Error(f"GeoConfig.own_places: {problem}", id="cfg_geo.E001") for problem in error.problems]
    return []


@register(Tags.database)
def check_own_places_fit_the_tables(app_configs=None, databases=None, **kwargs):
    """A warning only: `migrate` runs this too, before the countries and their cities are loaded."""
    from .models import Country, Place
    from .services.own_places import OwnPlaceLoader, OwnPlacesError, read_list
    from .services.own_rows import own_places_path

    if not (path := own_places_path()) or router.db_for_write(Place) not in (databases or ()):
        return []
    try:
        if not Country.objects.exists():
            return []
        problems = OwnPlaceLoader(read_list(path)).problems
    except (DatabaseError, OwnPlacesError):
        return []  # Before the first migration there is no table yet; what is wrong with the list itself is cfg_geo.E001.
    return [Warning(f"GeoConfig.own_places: {problem}", hint="Until it is put right `manage.py geo_populate --source own --apply` writes nothing.", id="cfg_geo.W002") for problem in problems]
