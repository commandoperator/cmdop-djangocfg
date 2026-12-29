"""What a page may not write itself: the numbers of our links, their hosts, and the lines around a part. And whose host an address has."""

from __future__ import annotations

import re
from functools import lru_cache
from urllib.parse import urlsplit

import idna

from .source import INVISIBLE, without_controls

# A link stands in a line as \x01 + index of its address + \x02 until its part is known. No page can write these: control characters are gone.
# The host of a foreign link is inside its mark, so neither a cut nor a limit can part the two.
MARK = re.compile("\x01(\\d*)((?: → [^\x02]+)?)\x02 ?")
# Between a bracket and its number may stand a mark: one that gets no number leaves nothing behind.
_GAP = r"(?:\s|\x01[^\x02]*\x02)*+"
_FORGED = re.compile(rf"[\[［【〔〚⟦❲]({_GAP}\w{{0,2}}\d{{1,6}}{_GAP})[\]］】〕〛⟧❳]")
_FORGED_HOST = re.compile(rf"[\[［【〔〚⟦❲](?={_GAP}(?:\w{{0,2}}\d{{1,6}}{_GAP})?[-–—=~]*[>›»])")  # "[5 › bank.example]"
_IN_WORD = r"(?<![\w\])])"  # a[0] in a listing stays
_FORGED_IN_CODE, _FORGED_HOST_IN_CODE = re.compile(_IN_WORD + _FORGED.pattern), re.compile(_IN_WORD + _FORGED_HOST.pattern)
_FRAME = re.compile(rf"<<<(?={_GAP}page)|(?<=page)>>>", re.IGNORECASE)
_BRACKETS = str.maketrans("<>", "‹›")
# The lines that ``Page.show`` puts around a text: with them a page could end itself and begin as another.
HEAD = re.compile(rf"[|｜](?={_GAP}part\s+\d+\s+of\s+\d)", re.IGNORECASE)
_FOOT = re.compile(rf"^((?:\x01[^\x02]*\x02|\W)*+(?:left out|next){_GAP})[:：]", re.IGNORECASE)
_ARROWS = re.compile("[→⇒⇨➔➙➛-➯➱-➾⟶⟹⟼⟾⤏⭢⮕￫\U0001f812\U0001f816\U0001f81a\U0001f846\U0001f852\U0001f862\U0001f872\U0001f882]")


def defuse(line: str, *, code: bool = False) -> str:
    line = (_FORGED_IN_CODE if code else _FORGED).sub(r"(\1)", line)
    line = (_FORGED_HOST_IN_CODE if code else _FORGED_HOST).sub("(", line)
    line = _FOOT.sub(r"\1 -", HEAD.sub("/", line))
    return _FRAME.sub(lambda found: found[0].translate(_BRACKETS), line)


def begins(line: str) -> str:
    """The rest of a line that was cut: ``[5]`` was left standing after a word of a listing, and is now the beginning."""
    line = _FORGED.sub(r"(\1)", line, count=1) if _FORGED.match(line) else "(" + line[1:] if _FORGED_HOST.match(line) else line
    return _FOOT.sub(r"\1 -", line)


def clean_text(text: str) -> str:
    """A page's own words: no control or invisible characters, and never our arrow, which names the host of a foreign link."""
    return _ARROWS.sub("›", INVISIBLE.sub("", without_controls(text)))


def one_line(text: str, limit: int) -> str:
    line = defuse(" ".join(clean_text(text).split()))
    return line if len(line) <= limit else line[:limit] + "…"


@lru_cache(maxsize=1_000)
def _ascii(host: str) -> str:
    """As ``httpx`` does it when ``fetch`` asks. Python's own codec follows the older standard: it says "fass" for "faß", which is another site."""
    return idna.encode(host).decode("ascii") if len(host) <= 253 else ""


def host_of(address: str) -> str:
    """The host as it is asked for, in ASCII: a name in look-alike letters shows itself. "" when it is none to open."""
    try:
        split = urlsplit(address)
        host = split.hostname or ""
        if not host.isascii():
            host = _ascii(host)
    except (ValueError, UnicodeError):  # IDNAError is a UnicodeError
        return ""
    plain = split.username is None and split.password is None and re.fullmatch(r"[a-z0-9_.:-]{1,253}", host)
    return host if plain and split.scheme in ("http", "https") and "\\" not in address else ""


__all__ = ["HEAD", "MARK", "begins", "clean_text", "defuse", "host_of", "one_line"]
