"""robots.txt after RFC 9309: which rules are ours, and whether a path may be read. No network here.

``urllib.robotparser`` is not used: it knows neither ``*`` nor ``$`` inside a path and takes the first rule that fits instead of the longest.
"""

from __future__ import annotations

import re
from urllib.parse import quote, unquote_to_bytes

MAX_BYTES = 500 * 1024  # what the standard asks a reader to take at least; the rest is not read
_TOKEN = re.compile(r"[a-z_-]+")
Rule = tuple[bool, str]  # allowed?, pattern


def rules_for(text: str, agent: str) -> list[Rule]:
    """The rules of every group that names ``agent``; without one, those of the groups for ``*``."""
    ours: list[Rule] = []
    everybody: list[Rule] = []
    named = False
    names: set[str] = set()
    in_rules = False
    for line in text.splitlines():
        key, colon, value = line.split("#", 1)[0].partition(":")
        key, value = key.strip().lower(), value.strip()
        if not colon:
            continue
        if key == "user-agent":
            if in_rules:
                names, in_rules = set(), False
            token = _TOKEN.match(value.lower())
            names.add("*" if value.startswith("*") else token.group() if token else "")
            named = named or agent in names
        elif key in ("allow", "disallow"):
            in_rules = True
            if value:  # an empty "Disallow:" forbids nothing
                rule = (key == "allow", _normal(value))
                if agent in names:
                    ours.append(rule)
                if "*" in names:
                    everybody.append(rule)
    return ours if named else everybody


def may_read(rules: list[Rule], path: str) -> bool:
    """The longest pattern that fits decides; between two of one length the one that allows."""
    path = _normal(path)
    best = max(((len(pattern), allowed) for allowed, pattern in rules if _fits(pattern, path)), default=(0, True))
    return best[1]


def _normal(path: str) -> str:
    """``/%7Ea`` and ``/~a`` are one path, ``%2F`` and ``/`` are not."""
    kept = re.sub(r"%(2[fF])", "%25\\1", path)
    return quote(unquote_to_bytes(kept), safe="/*$?&=~!'()+,;:@%")


def _fits(pattern: str, path: str) -> bool:
    """Piece after piece from the left, without a regular expression: the pattern is a stranger's."""
    ends = pattern.endswith("$")
    first, *rest = (pattern[:-1] if ends else pattern).split("*")
    if not path.startswith(first):
        return False
    at = len(first)
    if not rest:
        return not ends or at == len(path)
    last = rest.pop() if ends else ""
    for piece in rest:
        found = path.find(piece, at)
        if found < 0:
            return False
        at = found + len(piece)
    return not ends or (len(path) - len(last) >= at and path.endswith(last))


__all__ = ["MAX_BYTES", "may_read", "rules_for"]
