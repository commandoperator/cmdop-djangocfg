"""
What `geocode` and `reverse_geocode` left in the cache before 2.4.296, for 30 and 7 days.

An old answer becomes a row of `MapAnswer` the first time it is needed, so an update sends no wave of requests to the map. Thirty days after
the update the cache holds none any more; this file can go then.
"""

from __future__ import annotations

import hashlib
import json
import logging
from typing import TYPE_CHECKING

from django.core.cache import cache

from .maps import BUILDING, PLACE, STREET
from .schemas import GeocodingResult, ReverseGeocodingResult
from .validation import country_codes_conflict, with_verdict

if TYPE_CHECKING:
    from .map_memory import Question

logger = logging.getLogger(__name__)

CACHE_PREFIX = "geo:geocoding:"
#: Answers of our own table, today's and those of 2.4.290 and before; the table is asked first anyway.
_OWN = ("local town", "local reference row")


def cache_key(operation: str, *args) -> str:
    """Hash an unambiguous input tuple for the shared result cache."""
    key_data = json.dumps([operation, *args], ensure_ascii=False, separators=(",", ":"))
    return f"{CACHE_PREFIX}{operation}:{hashlib.sha256(key_data.encode('utf-8')).hexdigest()}"


def find(question: Question) -> tuple[GeocodingResult | ReverseGeocodingResult, str] | None:
    """The old answer with its precision, as far as its words tell it. Judged anew: older ones were measured against the country alone."""
    try:
        if question.kind == "point":
            return _of_a_point(question)
        return _of_an_address(question) if question.kind == "address" else None
    except Exception as error:  # noqa: BLE001 - the cache is away or the entry is of another make: then there is no old answer
        logger.debug("Geo: no old answer (%s)", type(error).__name__)
        return None


def _of_an_address(question: Question) -> tuple[GeocodingResult, str] | None:
    kept = cache.get(cache_key("geocode", question.text, question.country or None))
    if not kept:
        return None
    old = GeocodingResult(**{**kept, "source": "nominatim"})
    if old.validation_reason in _OWN or old.validation_status == "invalid" or country_codes_conflict(question.country, old.address.country_code):
        return None
    precision = BUILDING if old.address.house_number else STREET if old.address.street else PLACE
    return with_verdict(old, question.country or None, question.text), precision


def _of_a_point(question: Question) -> tuple[ReverseGeocodingResult, str] | None:
    latitude, longitude = map(float, question.text.split(","))
    kept = cache.get(cache_key("reverse", f"{latitude},{longitude}"))
    if not kept or not (kept.get("address") or {}).get("country"):  # the nearest town of our own table has no name of its country
        return None
    old = ReverseGeocodingResult(**{**kept, "source": "nominatim"})
    return ReverseGeocodingResult(display_name=old.display_name, address=old.address, source=old.source), ""


__all__ = ["cache_key", "find"]
