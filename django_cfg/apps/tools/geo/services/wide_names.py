"""
The names of countries and provinces, which every address is read with.

They hardly ever change and were three queries and thousands of rows for each address, so a process keeps them for some minutes. Nothing
that depends on an address is kept. A load throws them away in its own process; what is changed otherwise, in the admin or in another
process, is seen after KEEP_SECONDS. The project's own places (`own_rows.py`) are kept in the same way.
"""

from __future__ import annotations

import threading
import time
from collections import defaultdict
from collections.abc import Callable
from typing import TypeVar

from django.db import connections, router, transaction

from .database import plain_name, without_the
from .own_rows import OwnRows
from .schemas import PlaceDTO

KEEP_SECONDS = 300

T = TypeVar("T")


class WideNames:
    """What the tables Country and State hold, and with a source its spellings of them. Shared by threads: complete once made, and never changed."""

    def __init__(self, using: str, with_spellings: bool) -> None:
        self.with_spellings = with_spellings
        self.countries: dict[int, PlaceDTO] = {}
        self.provinces: dict[int, PlaceDTO] = {}
        self.iso2: dict[int, str] = {}
        self.country_names: dict[str, PlaceDTO] = {}
        self.country_codes: dict[str, PlaceDTO] = {}
        province_names: dict[str, list[PlaceDTO]] = defaultdict(list)
        self.province_codes: dict[str, list[PlaceDTO]] = {}
        self.spelled: dict[str, set[tuple[str, int]]] = {}
        self._load_countries(using)
        self._load_provinces(using, province_names)
        if with_spellings:
            self._load_spellings(using, province_names)
        self.province_names = dict(province_names)

    def _load_countries(self, using: str) -> None:
        from ..models import Country

        native_names = {}
        rows = Country.objects.using(using).filter(is_active=True).order_by("id")
        for pk, name, native, iso2, iso3, latitude, longitude in rows.values_list("id", "name", "native", "iso2", "iso3", "latitude", "longitude"):
            country = self.countries[pk] = PlaceDTO(table="country", id=pk, name=name, kind="country", latitude=latitude, longitude=longitude)
            self.iso2[pk] = iso2
            self.country_names.setdefault(without_the(plain_name(name)), country)
            native_names.setdefault(without_the(plain_name(native or name)), country)
            self.country_codes.update({code.upper(): country for code in (iso2, iso3) if code})
        self.country_names = native_names | self.country_names
        if britain := self.country_codes.get("GB"):
            self.country_codes.setdefault("UK", britain)  # reserved by ISO for it, and what people write

    def _load_provinces(self, using: str, names: dict[str, list[PlaceDTO]]) -> None:
        from ..models import State

        rows = State.objects.using(using).filter(is_active=True, country_id__in=self.countries).order_by("id")
        for pk, name, code, country_id, latitude, longitude in rows.values_list("id", "name", "iso2", "country_id", "latitude", "longitude"):
            parents = (self.countries[country_id],)
            province = self.provinces[pk] = PlaceDTO(table="state", id=pk, name=name, kind="province", latitude=latitude, longitude=longitude, parents=parents)
            names[without_the(plain_name(name))].append(province)
            if code:
                self.province_codes.setdefault(code.upper(), []).append(province)

    def _load_spellings(self, using: str, names: dict[str, list[PlaceDTO]]) -> None:
        """What a source calls our countries and provinces. A name that a country has itself is never taken from it."""
        from ..models import PlaceName

        rows = PlaceName.objects.using(using).filter(place=None, country_id__in=self.countries).order_by("country_id", "id")
        for plain, state_id, country_id in rows.values_list("plain", "state_id", "country_id").iterator():
            name, owner = without_the(plain), self.countries[country_id] if state_id is None else self.provinces.get(state_id)
            if owner is None:
                continue  # switched off
            self.spelled.setdefault(name, set()).add((owner.table, owner.id))
            if state_id is None:
                self.country_names.setdefault(name, owner)
            elif owner not in names[name]:
                names[name].append(owner)


_kept: dict[str, tuple[float, WideNames]] = {}  # by database alias, with the time of reading
_kept_own: dict[str, tuple[float, OwnRows]] = {}
_lock = threading.Lock()
_loads = 0  # how often they were thrown away: what was read before that is not kept after it


def wide_names(with_spellings: bool) -> WideNames:
    """Those of this process, read anew when they are old. Two threads may read them at once; both answers are right."""
    return _keep(_kept, lambda using: WideNames(using, with_spellings), lambda names: names.with_spellings == with_spellings)


def kept_own_rows() -> OwnRows:
    """For `own_rows()`, which asks only when the project has a list."""
    return _keep(_kept_own, OwnRows, lambda rows: True)


def _keep(kept: dict[str, tuple[float, T]], read: Callable[[str], T], is_right: Callable[[T], bool]) -> T:
    from ..models import Country

    using = router.db_for_read(Country)
    if _in_a_test(using):
        return read(using)
    with _lock:
        read_at, held = kept.get(using, (0.0, None))
        loads = _loads
    now = time.monotonic()
    if held and is_right(held) and now - read_at < KEEP_SECONDS:
        return held
    fresh = read(using)
    with _lock:
        if loads == _loads:
            kept[using] = now, fresh
    return fresh


def forget_wide_names(using: str | None = None) -> None:
    """Read them anew at the next address. `using` is the database that was just written: when its transaction is still open, once more after it."""
    global _loads
    with _lock:
        _kept.clear()
        _kept_own.clear()
        _loads += 1
    if using and connections[using].in_atomic_block:
        transaction.on_commit(forget_wide_names, using=using)


def _in_a_test(using: str) -> bool:
    """Inside a TestCase, whose rows are rolled back: the next test, of any project, must not find them here."""
    return any(getattr(block, "_from_testcase", False) for block in connections[using].atomic_blocks)


__all__ = ["wide_names", "kept_own_rows", "forget_wide_names", "WideNames", "KEEP_SECONDS"]
