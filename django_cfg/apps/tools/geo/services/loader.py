"""Populate the Geo tables from installed reference data or an existing JSON cache."""

import json
import logging
from collections.abc import Iterable, Iterator
from itertools import batched
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured
from django.db import connections, router, transaction
from django.db.models.signals import post_save, pre_save

from ._dataset import installed_rows
from .comparison import REFRESHED, Kind, Table
from .wide_names import forget_wide_names

logger = logging.getLogger(__name__)

_TABLE_FILES = ("countries.json", "states.json", "cities.json")
_COUNTRY_FIELDS = (
    "iso3", "numeric_code", "capital", "currency", "currency_name", "currency_symbol",
    "tld", "native", "region", "subregion", "nationality", "timezones", "translations",
    "emoji",
)


def _coordinate(value) -> float | None:
    return None if value is None or value == "" else float(value)


def _country_fields(row: dict) -> dict:
    return {
        "id": row["id"],
        "iso2": row["iso2"],
        "name": row["name"],
        "latitude": _coordinate(row.get("latitude")),
        "longitude": _coordinate(row.get("longitude")),
        "phonecode": row.get("phone_code", row.get("phonecode")),
        **{field: row.get(field) for field in _COUNTRY_FIELDS},
    }


def _state_fields(row: dict) -> dict:
    return {
        "id": row["id"],
        "name": row["name"],
        "country_id": row["country_id"],
        "iso2": row.get("state_code") or row.get("iso2"),
        "type": row.get("type"),
        "latitude": _coordinate(row.get("latitude")),
        "longitude": _coordinate(row.get("longitude")),
    }


def _city_fields(row: dict) -> dict:
    return {
        "id": row["id"],
        "name": row["name"],
        "state_id": row.get("state_id"),
        "country_id": row["country_id"],
        "latitude": float(row["latitude"]),
        "longitude": float(row["longitude"]),
    }


def _upsert(model, rows: Iterable[dict], using: str) -> int:
    manager = model.objects.using(using)
    bulk = connections[using].features.supports_update_conflicts_with_target
    # A host may use Geo model save signals. Preserve their ordinary ORM path.
    bulk = bulk and not pre_save.has_listeners(model) and not post_save.has_listeners(model)
    count = 0
    for batch in batched(rows, 500):
        if bulk:
            manager.bulk_create(
                [model(**row) for row in batch],
                update_conflicts=True,
                unique_fields=["id"],
                update_fields=[key for key in batch[0] if key != "id"],
            )
        else:
            for row in batch:
                pk = row.pop("id")
                manager.update_or_create(pk=pk, defaults=row)
        count += len(batch)
    return count


class GeoDataLoader:
    """Read reference rows offline and upsert the requested markets by their stable IDs."""

    def __init__(self, cache_dir: Path | None = None):
        # Legacy installations may already have one or more flat JSON files.
        # New installations only read versioned resources and need no writable directory.
        self.cache_dir = Path(cache_dir) if cache_dir is not None else Path(__file__).parents[1] / "data"

    def _rows(
        self, filename: str, force: bool, country_codes: set[str] | None = None,
    ) -> Iterator[dict]:
        if filename not in _TABLE_FILES:
            raise ValueError(f"Unknown Geo data file: {filename}")
        cache = self.cache_dir / filename
        if not force and cache.is_file():
            yield from json.loads(cache.read_text(encoding="utf-8"))
        else:
            yield from installed_rows(filename, country_codes)

    def download_json(self, filename: str, force: bool = False) -> list:
        """Read a complete local table. With force, bypass loose legacy cache files."""
        return list(self._rows(filename, force))

    def _selection(self, force: bool, countries: list[str] | None):
        """The chosen countries and a reader of the states or cities that belong to them."""
        wanted = {code.strip().upper() for code in countries or [] if code and code.strip()}
        country_rows = self.download_json("countries.json", force=force)
        if wanted:
            country_rows = [row for row in country_rows if row["iso2"].upper() in wanted]
            missing = wanted - {row["iso2"].upper() for row in country_rows}
            if missing:
                raise ValueError(
                    f"Unknown ISO2 code(s) in the country filter: {', '.join(sorted(missing))}. "
                    "Check them against the installed Geo dataset."
                )
        country_ids = {row["id"] for row in country_rows}

        def children(filename: str) -> Iterator[dict]:
            # Existing subclasses can provide their own flat tables through download_json.
            if type(self).download_json is not GeoDataLoader.download_json:
                source = self.download_json(filename, force=force)
            else:
                source = self._rows(filename, force, wanted)
            for row in source:
                if not wanted or row["country_id"] in country_ids:
                    yield row

        return country_rows, children

    def compare(self, countries: list[str] | None = None) -> Table:
        """How the cities in the database differ from the installed data. Writes nothing; without a selection, the countries that have cities here."""
        from ..models import City, Country

        using = router.db_for_read(City)
        if not countries:
            filled = City.objects.using(using).order_by().values("country_id").distinct()
            countries = list(Country.objects.using(using).filter(pk__in=filled).values_list("iso2", flat=True))
            if not countries:
                return Table({})
            shipped = {row["iso2"] for row in self.download_json("countries.json", force=True)}
            countries = [code for code in countries if code in shipped]
        country_rows, children = self._selection(True, countries)
        table = Table.read(City, [row["id"] for row in country_rows], using)
        for _ in table.sort(map(_city_fields, children("cities.json"))):
            pass
        return table

    def populate_database(self, force: bool = False, countries: list[str] | None = None, add_new: bool = False) -> dict:
        """Atomically load the selected ISO2 markets; an empty selection means all.

        A country with no rows yet is loaded whole. In one that has them, the rows that are there are put right and nothing is
        added: `add_new` adds the places that are really new, never one that is here under another id. `is_active` is the
        project's own and is never changed. An id that names another place now is left as it is.
        """
        from ..models import City, Country, State

        country_rows, children = self._selection(force, countries)
        country_ids = {row["id"] for row in country_rows}
        using = router.db_for_write(Country)
        if any(router.db_for_write(model) != using for model in (State, City)):
            raise ImproperlyConfigured("Geo countries, states and cities must share one writable database")

        def chosen(table: Table, rows: Iterable[dict]) -> Iterator[dict]:
            for kind, row in table.sort(rows):
                if row["country_id"] not in table.filled or kind in REFRESHED or (add_new and kind is Kind.NEW):
                    yield row

        with transaction.atomic(using=using):
            stats = {"countries": _upsert(Country, map(_country_fields, country_rows), using)}
            states = Table.read(State, country_ids, using)
            usable: set[int] = set()

            def loaded_states() -> Iterator[dict]:
                for row in chosen(states, map(_state_fields, children("states.json"))):
                    usable.add(row["id"])
                    yield row

            stats["states"] = _upsert(State, loaded_states(), using)
            cities = Table.read(City, country_ids, using)

            def loaded_cities() -> Iterator[dict]:
                for row in chosen(cities, map(_city_fields, children("cities.json"))):
                    # A state that was not loaded (new, or its id names another one here): the city keeps the state it has.
                    if row["state_id"] is not None and row["state_id"] not in usable:
                        held = cities.held.get(row["id"])
                        row["state_id"] = held.state_id if held else None
                    yield row

            stats["cities"] = _upsert(City, loaded_cities(), using)
        forget_wide_names(using)
        logger.info("Geo database populated: %s", stats)
        return stats

    def clear_cache(self) -> None:
        """Remove the three loose legacy cache files, if present."""
        for filename in _TABLE_FILES:
            cache_file = self.cache_dir / filename
            if cache_file.is_file():
                cache_file.unlink(missing_ok=True)


__all__ = ["GeoDataLoader"]
