"""
The one way to an outside map: a turn that all processes of the project share, a pause after a refusal, and the switch.

Each map has one mark in the shared cache. Whoever asks puts it there first, so there are never two at once; after the answer it stays for the
gap that the map wants. The cache counts the time and no process compares clocks, so a clock that is wrong matters to nobody. A process that
dies while it asks leaves the mark, and it ends by itself. Whatever is in doubt (no answer from the cache, no shared cache, a switch that
cannot be read), no request goes out.
"""

from __future__ import annotations

import logging
import math
import os
import sys
import time
from collections.abc import Callable
from typing import TypeVar
from uuid import uuid4

from django.conf import settings
from django.core.cache import DEFAULT_CACHE_ALIAS, cache, caches

from django_cfg.core.state import get_current_config
from django_cfg.core.utils.background import in_rq_job, release_connections, run_detached
from django_cfg.core.utils.runtime_paths import is_dev_server_command
from django_cfg.models.django.constance import GEO_MAP_SWITCH
from django_cfg.models.django.geo import OutsideMap

from .maps import MapRefused

logger = logging.getLogger(__name__)
T = TypeVar("T")

#: Longer than any request: the timeouts below hold for connecting, sending and reading each.
HOLD_S = 120
PEOPLE_TIMEOUT_S = 5.0
JOB_TIMEOUT_S = 20.0
LOOK_AGAIN_S = 0.1
#: After a refusal: an hour, and a day when the next one comes within a week. What the map asks for in Retry-After holds when it is longer.
FIRST_PAUSE_S = 3600
NEXT_PAUSE_S = 86400
WEEK_S = 7 * 86400
_said: set[str] = set()  # what this process has logged


class NoTurn(Exception):
    """No request went out. `why`: "off" (nobody may ask), "shut" (the map refused us lately), "busy" (not within the time)."""

    def __init__(self, why: str) -> None:
        super().__init__(why)
        self.why = why


class NotNeeded(Exception):
    """Somebody else has got the answer while we waited for our turn. No request went out."""


def the_maps() -> list[OutsideMap]:
    return list(getattr(getattr(get_current_config(), "geo", None), "maps", None) or [])


def is_job() -> bool:
    """Scripts have the slower pace: an RQ job, and a command of manage.py that is no server. A thread of a web process counts as people."""
    if in_rq_job():
        return True
    return os.path.basename(sys.argv[0] if sys.argv else "") in ("manage.py", "django-admin") and not is_dev_server_command()


def why_off(job: bool) -> str | None:
    """Why nobody asks a map until somebody changes a setting; None when it may be asked."""
    if not the_maps():
        return _say("no map", "Geo asks no outside map: GeoConfig(map=...) names none, so addresses are answered from the project's own tables alone.")
    if _is_switched_off():
        return f"switched off by {GEO_MAP_SWITCH.name}"
    if not cache_is_shared():
        # One process at a developer's desk can count for itself. Several on a server cannot, and the rule is for all of them together.
        if job or not (settings.DEBUG and _cache_has("LocMemCache")):
            return _say("no shared cache", "Geo asks no outside map: without a Redis cache the processes cannot keep one pace together. Set redis_url.")
    return None


def ask(one: OutsideMap, call: Callable[[float], T], *, job: bool, until: float, still_needed: Callable[[], bool] = lambda: True) -> T:
    """`call(timeout)`, which sends one request, when it is our turn. `until` (of `time.monotonic`) is the latest moment for it to start.

    Raises NoTurn or NotNeeded when nothing was sent, and MapFailed.
    """
    if why_off(job):
        raise NoTurn("off")
    release_connections()  # whoever waits for somebody else's server holds no database connection
    token = _wait_for_turn(one, job, until)
    gap = 0.0
    try:
        if not still_needed():
            raise NotNeeded
        release_connections()
        gap = one.people_gap
        return call(JOB_TIMEOUT_S if job else PEOPLE_TIMEOUT_S)
    except MapRefused as refused:
        _pause(one, refused)
        raise
    finally:
        _give_back(one, token, gap)


def cache_is_shared() -> bool:
    """Only Redis: the file and the database cache can give one mark to two processes at once."""
    return _cache_has("RedisCache")


def _cache_has(name: str) -> bool:
    return any(cls.__name__ == name for cls in type(caches[DEFAULT_CACHE_ALIAS]).__mro__)


def _is_switched_off() -> bool:
    if GEO_MAP_SWITCH.name not in getattr(settings, "CONSTANCE_CONFIG", {}):
        return False  # settings that DjangoConfig did not make: there is no such switch
    try:
        from constance import config

        return not getattr(config, GEO_MAP_SWITCH.name)
    except Exception as error:  # noqa: BLE001 - it cannot be read, so it may be off
        logger.warning("Geo: the switch %s cannot be read (%s): the map is not asked", GEO_MAP_SWITCH.name, type(error).__name__)
        return True


def _key(one: OutsideMap, what: str) -> str:
    return f"geo:map:{one.host}:{what}"


def _wait_for_turn(one: OutsideMap, job: bool, until: float) -> str:
    token = uuid4().hex
    while time.monotonic() <= until:
        try:
            if cache.get(_key(one, "shut")):
                raise NoTurn("shut")
            if _take(one, token, job):
                return token
        except NoTurn:
            raise
        except Exception as error:  # noqa: BLE001 - Redis is away: who asked last is not known
            logger.warning("Geo: the cache gives no turn (%s): the map is not asked", type(error).__name__)
            break
        time.sleep(LOOK_AGAIN_S)
    raise NoTurn("busy")


def _take(one: OutsideMap, token: str, job: bool) -> bool:
    slower = job and one.job_gap > one.people_gap
    if slower and cache.get(_key(one, "job")):
        return False
    if not cache.add(_key(one, "turn"), token, HOLD_S):
        return False
    # Looked at again now that nobody else can ask: the one before us may have been refused.
    if not cache.get(_key(one, "shut")) and (not slower or cache.add(_key(one, "job"), 1, math.ceil(one.job_gap))):
        return True
    cache.delete(_key(one, "turn"))
    return False


def _give_back(one: OutsideMap, token: str, gap: float) -> None:
    try:
        if 0 < gap < 1:  # some caches count whole seconds only
            time.sleep(gap)
        if cache.get(_key(one, "turn")) != token:
            return  # we took longer than HOLD_S, and it is somebody else's by now
        if gap >= 1:
            cache.touch(_key(one, "turn"), math.ceil(gap))
        else:
            cache.delete(_key(one, "turn"))
    except Exception as error:  # noqa: BLE001 - the mark ends by itself, HOLD_S after it was put there
        logger.warning("Geo: the turn could not be given back (%s)", type(error).__name__)


def _pause(one: OutsideMap, refused: MapRefused) -> None:
    """Called while it is our turn, so two refusals are never counted at once."""
    try:
        is_first = not cache.get(_key(one, "refused"))
        seconds = max(FIRST_PAUSE_S if is_first else NEXT_PAUSE_S, min(refused.retry_after or 0, WEEK_S))
        cache.set(_key(one, "shut"), str(refused), math.ceil(seconds))
        cache.set(_key(one, "refused"), 1, math.ceil(seconds) + WEEK_S)
    except Exception:  # noqa: BLE001 - without the cache nobody gets a turn either
        logger.warning("Geo: %s refused us (%s), and the pause could not be kept", one.host, refused, exc_info=True)
        return
    logger.warning("Geo: %s refused us (%s): nobody asks it for %d minutes", one.host, refused, seconds // 60)
    if is_first:
        run_detached(_write_letter, one.host, str(refused), name="geo-map-letter")


def _write_letter(host: str, refused: str) -> None:
    from django_cfg.modules.django_email import send_admin_notification

    config = get_current_config()
    try:
        send_admin_notification(
            subject=f"[{getattr(config, 'project_name', '') or 'Django'}] The map refuses our requests",
            message=(
                f"{host} answered {refused}. Nobody asks it for an hour, and for a day each time it refuses again within a week; you get this letter once.\n\n"
                "Addresses wait in the queue meanwhile. Projects on one server share its address, so another one may be the cause.\n"
                f"To stop asking altogether, switch {GEO_MAP_SWITCH.name} off in the admin, Dashboard, Settings.\n"
                "The rules of the public Nominatim: https://operations.osmfoundation.org/policies/nominatim/"
            ),
            wait=True,
        )
    except Exception:  # noqa: BLE001 - a letter must not turn a refusal into a crash
        logger.warning("Geo: the letter about the refusal could not be sent", exc_info=True)


def _say(key: str, message: str) -> str:
    if key not in _said:
        _said.add(key)
        logger.warning(message)
    return key


__all__ = ["NoTurn", "NotNeeded", "ask", "cache_is_shared", "is_job", "the_maps", "why_off"]
