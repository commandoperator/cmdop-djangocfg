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
        "is_active": True,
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
        "is_active": True,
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
        "is_active": True,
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

    def populate_database(self, force: bool = False, countries: list[str] | None = None) -> dict:
        """Atomically upsert the selected ISO2 markets; an empty selection imports all."""
        from ..models import City, Country, State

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

        using = router.db_for_write(Country)
        if any(router.db_for_write(model) != using for model in (State, City)):
            raise ImproperlyConfigured("Geo countries, states and cities must share one writable database")
        with transaction.atomic(using=using):
            stats = {
                "countries": _upsert(Country, map(_country_fields, country_rows), using),
                "states": _upsert(State, map(_state_fields, children("states.json")), using),
                "cities": _upsert(City, map(_city_fields, children("cities.json")), using),
            }
        logger.info("Geo database populated: %s", stats)
        return stats

    def clear_cache(self) -> None:
        """Remove the three loose legacy cache files, if present."""
        for filename in _TABLE_FILES:
            cache_file = self.cache_dir / filename
            if cache_file.is_file():
                cache_file.unlink(missing_ok=True)


__all__ = ["GeoDataLoader"]
