"""
Whether an answer of the map that is a street or a building is the one that the address names.

"Old Quarter, Port Alder" names an area, and the map may give a street in it, for the area is in its name: "Old Quarter Lane". A home there
would stand in a street that nobody named. So where our tables know the first part of the address as a place, a street counts only when
another part names it.
"""

from __future__ import annotations

from .addresses import resolve_many
from .database import plain_name

#: Plain forms. They say that a name is one of a street, and are left out when two names are compared, for one is written "Jl." and the other "Jalan".
_STREET_WORDS = frozenset(
    "street st road rd avenue ave av lane ln drive dr way boulevard blvd highway hwy close court ct crescent cres terrace trail alley path "
    "calle c avenida avda carrera cra callejon camino carretera paseo rue chemin allee route rua estrada travessa via viale corso strada "
    "strasse str weg straat laan jalan jl jln gang gg soi thanon ulica ul ulitsa".split()
)


def names_the_street(address: str, country: str, road: str) -> bool:
    """`road` is the street of the answer, empty when the map tells none."""
    parts = [part.strip() for part in address.split(",") if plain_name(part)]
    first = next((part for part in parts if _words(part)), None)
    if first is None:
        return True  # house numbers alone: our tables know nothing of it
    found, alone = resolve_many([(", ".join(_without_numbers(part) for part in parts), country or None), (_without_numbers(first), country or None)])
    not_places = {plain_name(part) for part in found.rest}
    is_a_place = found.status != "none" and plain_name(_without_numbers(first)) not in not_places
    if not is_a_place and not (found.status == "one_of_several" and alone.status != "none"):
        return True
    return any(_is_called(part, road) for part in parts if plain_name(_without_numbers(part)) in not_places)


def _is_called(part: str, road: str) -> bool:
    """ "Kerobokan Kelod" is a village, though a street is called after it: a part names a street by its word or its house number, unless the street has no such word."""
    of_the_road, of_the_part = _words(road), _words(part)
    name = of_the_road - _STREET_WORDS
    looks_like_one = bool(of_the_part & _STREET_WORDS) or any(char.isdigit() for char in part)
    return bool(name) and name <= of_the_part and (looks_like_one or not of_the_road & _STREET_WORDS)


def _words(text: str) -> set[str]:
    """ "St." is a saint, and a street at the end."""
    words = [word for word in plain_name(text).split() if not any(char.isdigit() for char in word)]
    return {"saint" if word == "st" and at < len(words) - 1 else word for at, word in enumerate(words)}


def _without_numbers(part: str) -> str:
    return " ".join(word for word in part.split() if not any(char.isdigit() for char in word)) or part


__all__ = ["names_the_street"]
