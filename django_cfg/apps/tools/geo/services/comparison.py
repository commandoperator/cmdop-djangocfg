"""How a filled Geo table differs from the installed reference data, row by row.

The outer data set changes ids between exports. So a reload may not simply write every row: a new id can be a city that is
already here under its old one (and the project's records point at the old one), and an old id can now name another place.
The data set also carries some towns twice: 5,835 pairs of one name within 25 km in 3.1.0, most in Romania, Mexico and Poland.
"""

from collections import Counter, defaultdict
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, field
from enum import StrEnum

from .validation import haversine_km

#: Farther than this from the shipped point counts as moved.
MOVED_KM = 1.0
#: Another name AND farther than this: the id names another place now.
OTHER_PLACE_KM = 50.0
#: The same name in the same country within this distance: the same place under another id.
SAME_PLACE_KM = 25.0


class Kind(StrEnum):
    SAME = "same"
    MOVED = "moved"
    RENAMED = "renamed"
    OTHER_PLACE = "other_place"
    NEW = "new"
    DOUBLE = "double"
    MISSING = "missing"


#: What a reload may write to a row that is there.
REFRESHED = frozenset({Kind.SAME, Kind.MOVED, Kind.RENAMED})


@dataclass(slots=True)
class Held:
    """A row of the table, as far as the comparison needs it."""

    name: str
    country_id: int
    latitude: float | None
    longitude: float | None
    state_id: int | None = None


def _km(row: dict, held: Held) -> float:
    points = (row["latitude"], row["longitude"], held.latitude, held.longitude)
    return 0.0 if None in points else haversine_km(*points)


def _key(country_id: int, name: str) -> tuple[int, str]:
    return country_id, name.strip().casefold()


@dataclass
class Table:
    """The rows held for the selected countries, and what each shipped row is to them."""

    held: dict[int, Held]
    counts: dict[int, Counter] = field(default_factory=lambda: defaultdict(Counter))

    def __post_init__(self) -> None:
        self.filled = {row.country_id for row in self.held.values()}
        self._by_name: dict[tuple[int, str], list[Held]] = defaultdict(list)
        for row in self.held.values():
            self._by_name[_key(row.country_id, row.name)].append(row)

    @classmethod
    def read(cls, model, country_ids: Iterable[int], using: str) -> "Table":
        columns = ["id", "name", "country_id", "latitude", "longitude"]
        if any(f.name == "state" for f in model._meta.fields):
            columns.append("state_id")
        rows = model.objects.using(using).filter(country_id__in=list(country_ids)).order_by().values_list(*columns)
        return cls({pk: Held(*rest) for pk, *rest in rows.iterator(chunk_size=5000)})

    def kind(self, row: dict) -> Kind:
        held = self.held.get(row["id"])
        if held is None:
            near = self._by_name.get(_key(row["country_id"], row["name"]), ())
            return Kind.DOUBLE if any(_km(row, other) <= SAME_PLACE_KM for other in near) else Kind.NEW
        distance = _km(row, held)
        renamed = _key(0, row["name"]) != _key(0, held.name)
        if renamed and distance > OTHER_PLACE_KM:
            return Kind.OTHER_PLACE
        if distance > MOVED_KM:
            return Kind.MOVED
        return Kind.RENAMED if renamed else Kind.SAME

    def sort(self, rows: Iterable[dict]) -> Iterator[tuple[Kind, dict]]:
        """Each shipped row with its kind; counts them, and at the end the held rows that nobody shipped."""
        left = dict.fromkeys(self.held)
        for row in rows:
            kind = self.kind(row)
            if kind is Kind.NEW and row["country_id"] in self.filled:
                # The data set carries some towns twice under two ids: the second one is a double of the first.
                self._by_name[_key(row["country_id"], row["name"])].append(Held(row["name"], row["country_id"], row["latitude"], row["longitude"]))
            self.counts[row["country_id"]][kind] += 1
            left.pop(row["id"], None)
            yield kind, row
        for pk in left:
            self.counts[self.held[pk].country_id][Kind.MISSING] += 1

    def total(self) -> Counter:
        return sum(self.counts.values(), Counter())


__all__ = ["REFRESHED", "Kind", "Table"]
