"""
Geocoding service.

Address to point (`geocode`), point to address (`reverse_geocode`) and suggestions (`autocomplete`). Our own tables answer first; the outside
maps of `GeoConfig(map=...)` are asked through `map_memory.py` and `map_pace.py` alone, and without `map` nobody outside is asked.
"""

import logging
import time
from typing import List, Optional

from django.core.cache import cache

from . import map_memory, map_pace, maps, old_answers
from .map_memory import Question, address_question, point_question
from .place_names import TableNames
from .schemas import (
    AddressComponents,
    AutocompleteResult,
    GeocodingResult,
    ReverseGeocodingResult,
)
from .validation import coordinates_in_domain

logger = logging.getLogger(__name__)

CACHE_TTL_AUTOCOMPLETE = 3600   # 1 hour
LOCAL_TOWN = "local town"  # `validation_reason` of an answer from our own table
MAX_LETTERS = 500  # longer texts are no address

#: So long an answer waits for its turn at the map. Who is typing has gone on by then.
WAIT_S = 2.0
WAIT_TYPING_S = 1.0


def _until(job: bool) -> float:
    """A job waits for its slot, as it always did: it would take the None of a turn that did not come for a miss."""
    slot = max((one.job_gap for one in map_pace.the_maps()), default=0) if job else 0
    return time.monotonic() + slot + WAIT_S


class GeocodingService:
    """
    Points of addresses and addresses of points.

    `geocode` gives None for whatever it cannot answer: unknown to the map, the map down, no turn, no `GeoConfig(map=...)`. Who has to
    know which, or keeps misses, uses `locate`.

    Usage:
        service = get_geocoding_service()
        result = service.geocode("Seoul, South Korea")
        reverse = service.reverse_geocode(37.5665, 126.978)
    """

    _instance: Optional["GeocodingService"] = None

    @classmethod
    def get_instance(cls) -> "GeocodingService":
        """Get singleton instance."""
        if cls._instance is None:
            cls._instance = cls()
        return cls._instance

    def geocode(
        self,
        address: str,
        country_code: Optional[str] = None,
    ) -> Optional[GeocodingResult]:
        """
        Convert address to coordinates.

        Args:
            address: Address string (e.g., "Seoul, South Korea")
            country_code: Optional ISO2 country code to limit search

        Returns:
            GeocodingResult or None if not found
        """
        if not address or not 2 <= len(address.strip()) <= MAX_LETTERS:
            return None

        address = address.strip()
        if local_result := self._geocode_local(address, country_code):
            return local_result
        return self._from_the_map(address_question(address, self._code(country_code)), GeocodingResult)

    def reverse_geocode(
        self,
        latitude: float,
        longitude: float,
    ) -> Optional[ReverseGeocodingResult]:
        """
        Convert coordinates to address.

        Args:
            latitude: Latitude
            longitude: Longitude

        Returns:
            ReverseGeocodingResult or None if not found. The nearest town of our own table when the map gives nothing.
        """
        if not coordinates_in_domain(latitude, longitude):
            return None
        local_result = self._reverse_local(latitude, longitude)
        result = self._from_the_map(point_question(latitude, longitude), ReverseGeocodingResult)
        if not result or not local_result:
            return result or local_result
        return result.model_copy(update={
            "city_id": local_result.city_id,
            "city_name": local_result.city_name,
            "distance_to_city_center": local_result.distance_to_city_center,
        })

    def autocomplete(
        self,
        query: str,
        limit: int = 5,
        lang: str = "en",
    ) -> List[AutocompleteResult]:
        """
        Suggestions while somebody types: our own cities, then what a Photon in `GeoConfig(map=...)` adds.

        A Nominatim is never asked, for the public one forbids it. When it is not our turn at the map, our own cities answer alone.

        Args:
            query: Search query (e.g., "seoul", "bali ind")
            limit: Max results (default 5)
            lang: Language code (default "en")

        Returns:
            List of AutocompleteResult
        """
        if not query or not 2 <= len(query.strip()) <= MAX_LETTERS:
            return []

        query = query.strip()
        results = self._autocomplete_local(query, limit)
        seen_coords = {(r.latitude, r.longitude) for r in results}
        for r in self._suggested_outside(query, limit, lang):
            if (r.latitude, r.longitude) not in seen_coords:
                results.append(r)
                seen_coords.add((r.latitude, r.longitude))
        return results[:limit]

    def _from_the_map(self, question: Question, result_type):
        """What the map has said to this question, now or before."""
        job = map_pace.is_job()
        until = _until(job)
        while map_memory.is_open(row := map_memory.remembered([question]).get(question.key)):
            try:
                fresh = map_memory.ask_one_map(question, job=job, until=until)
            except map_pace.NoTurn as no_turn:
                logger.info("Geo: the map was not asked (%s)", no_turn.why)
                break
            if fresh:
                return fresh
        return result_type(**{**row.answer, "source": "cache"}) if row and row.status == "found" else None

    def _suggested_outside(self, query: str, limit: int, lang: str) -> List[AutocompleteResult]:
        """In the cache for an hour and not in the table: half a word is no question that anybody asks again."""
        photon = next((one for one in map_pace.the_maps() if one.source == "photon"), None)
        if photon is None:
            return []
        cache_key = self._cache_key("suggest", query, limit, lang)
        try:
            if (cached := cache.get(cache_key)) is not None:
                return [AutocompleteResult(**r) for r in cached]
            job, until = map_pace.is_job(), time.monotonic() + WAIT_TYPING_S
            found = map_pace.ask(photon, lambda timeout: maps.suggest(photon, query, limit, lang, timeout), job=job, until=until)
            cache.set(cache_key, [r.model_dump() for r in found], CACHE_TTL_AUTOCOMPLETE)
            return found
        except map_pace.NoTurn:
            return []
        except maps.MapFailed as e:
            logger.warning(f"Photon autocomplete error: {e}")
            return []

    @staticmethod
    def _code(country: Optional[str]) -> str:
        """A name works too; what is no country bounds nothing."""
        country = (country or "").strip()
        if len(country) == 2 and country.isascii() and country.isalpha():
            return country.upper()
        found = TableNames().country(country) if country else None
        return (TableNames().iso2(found.id) if found else None) or ""

    def _autocomplete_local(
        self,
        query: str,
        limit: int = 5,
    ) -> List[AutocompleteResult]:
        """Search local city database for autocomplete."""
        from .database import get_geo_db

        db = get_geo_db()
        cities = db.search_cities(query, limit=limit)

        results = []
        for city in cities:
            results.append(AutocompleteResult(
                text=city.display_name,
                place_id=f"local:{city.id}",
                latitude=city.latitude,
                longitude=city.longitude,
                type="city",
            ))

        return results

    def _geocode_local(
        self,
        address: str,
        country_code: Optional[str] = None,
    ) -> Optional[GeocodingResult]:
        """The local table, for an address that is a town and nothing more. Anything else is for the map."""
        from .addresses import resolve
        from .database import get_geo_db

        found = resolve(address, country_code)
        is_a_town = found.status == "exact" and found.place.table == "city" and not found.rest
        city = get_geo_db().get_city(found.place.id) if is_a_town else None

        if city:
            return GeocodingResult(
                latitude=city.latitude,
                longitude=city.longitude,
                display_name=city.display_name,
                address=AddressComponents(
                    city=city.name,
                    state=city.state_iso2,
                    country_code=city.country_iso2,
                ),
                confidence=0.8,
                source="local",
                # Coordinates come straight from the reference table.
                validation_status="valid",
                validation_reason=LOCAL_TOWN,
                validation_distance_km=0.0,
            )

        return None

    def _reverse_local(
        self,
        latitude: float,
        longitude: float,
    ) -> Optional[ReverseGeocodingResult]:
        """Try to find nearest city in local database."""
        from .database import get_geo_db

        db = get_geo_db()
        nearby = db.get_nearby_cities(latitude, longitude, radius_km=50, limit=1)

        if nearby:
            result = nearby[0]
            return ReverseGeocodingResult(
                display_name=result.city.display_name,
                address=AddressComponents(
                    city=result.city.name,
                    state=result.city.state_iso2,
                    country_code=result.city.country_iso2,
                ),
                city_id=result.city.id,
                city_name=result.city.name,
                distance_to_city_center=result.distance_km,
                source="local",
            )

        return None

    def _cache_key(self, operation: str, *args) -> str:
        return old_answers.cache_key(operation, *args)


def get_geocoding_service() -> GeocodingService:
    """Get shared GeocodingService instance."""
    return GeocodingService.get_instance()


__all__ = ["GeocodingService", "get_geocoding_service"]
