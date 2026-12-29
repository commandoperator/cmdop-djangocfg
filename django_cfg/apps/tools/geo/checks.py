"""Say it when the cities in the database stand somewhere else than in the installed data, when the project's own list of places is wrong, and when
the outside map cannot be asked as the project expects."""

import re
from pathlib import Path

from django.apps import apps
from django.conf import settings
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


#: What a project calls to have an outside map asked.
_ASKS_A_MAP = re.compile(r"\b(get_geocoding_service|GeocodingService|locate|locate_later)\(")


def _project_files():
    """The code of the project's own apps, without their tests."""
    base = Path(getattr(settings, "BASE_DIR", None) or "/nowhere").resolve()
    for config in apps.get_app_configs():
        path = Path(config.path).resolve()
        if path.is_relative_to(base) and "site-packages" not in path.parts and config.name.split(".")[0] != "django_cfg":
            yield from (file for file in path.rglob("*.py") if not {"tests", "migrations", "node_modules"} & set(file.relative_to(path).parts))


@register("cfg_geo")
def check_a_map_is_named(app_configs=None, **kwargs):
    """Without `map` the calls answer from our own tables alone, and nobody would see why."""
    from .services.map_pace import the_maps

    if the_maps():
        return []
    for file in _project_files():
        try:
            code = file.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            continue
        if "apps.tools.geo" in code and _ASKS_A_MAP.search(code):
            break
    else:
        return []
    return [Warning(
        f"{file} looks up addresses, and GeoConfig names no map: only the project's own tables answer, and no street is found.",
        hint=(
            "Read https://operations.osmfoundation.org/policies/nominatim/ and decide: GeoConfig(map=PublicNominatim(contact=\"https://example.com/contact\")), "
            "or Nominatim(url=...) for a server of your own. Meant so? Silence cfg_geo.W003."
        ),
        id="cfg_geo.W003",
    )]


@register("cfg_geo")
def check_the_map_can_be_asked(app_configs=None, **kwargs):
    from django_cfg.core.state import get_current_config

    from .services.map_pace import cache_is_shared, the_maps

    if not the_maps():
        return []
    found = []
    if not cache_is_shared():
        who = "jobs do not ask the map, and people only in this process" if settings.DEBUG else "nobody asks the map"
        found.append(Warning(f"GeoConfig.map is set, but the cache is not Redis, so the processes cannot keep one pace together: {who}.", hint="Set redis_url.", id="cfg_geo.W004"))
    rq = getattr(get_current_config(), "django_rq", None)
    if rq is None or not rq.enabled:
        found.append(Warning(
            "GeoConfig.map is set, but django_rq is not enabled: addresses that wait for the map are never looked up.",
            hint="Enable django_rq, or run `manage.py geo_map --work` each 15 seconds and silence cfg_geo.W005.", id="cfg_geo.W005",
        ))
    return found
