"""The last line of a chat's instructions: in which language the model speaks to the person.

    ChatKind(...)                         # on, for a kind with tools: the language of the person's words, named by code
    ChatKind(..., answer_language="en")   # always English
    ChatKind(..., answer_language=False)  # nothing is added

A model that has just read a record answers in the record's language, however well the instructions ask for the person's (measured
2026-12-29: 0 of 105 wrong with the language named in the last line, 4 with a rule that names none). So the code names it where the
person's own words make it clear, and gives the rule where they do not. The language of the page and of the profile are no proof: people
read an English page and write Russian, and a profile keeps what a sign-up form had chosen. A wrong name is obeyed, so neither is used.
"""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from typing import Any

from django.conf.locale import LANG_INFO

from django_cfg.modules.django_llm.agent.chat.language import language_of

FOR_ANOTHER_READER = "A text for somebody else, like a letter, is in the language of its reader."
HOST_WINS = "If the text above fixes the language of your answers, that wins."
NAMED = "The person writes {name}: speak to them in {name}, whatever language records and tool results are in."
FIXED = "Speak to the person in {name}, whatever language they, the records and the tool results use."
NOT_CLEAR = (
    "The records are often in another language than the person's. Answer in the language of the person's last message, never in the language of a record."
)


def _name(code: str) -> str | None:
    """The English name of a language code; None for what is no language."""
    code = code.lower().replace("_", "-")
    base = code.split("-")[0]
    named = (LANG_INFO.get(known, {}).get("name") for known in (code, base))  # "zh-cn" has an entry and no name
    return next(filter(None, named), "Chinese" if base == "zh" else None)


def check(answer_language: Any, kind: str) -> None:
    """A wrong value is a mistake of the project: say so when the kind is made, not in a chat."""
    if not isinstance(answer_language, bool) and (not isinstance(answer_language, str) or _name(answer_language) is None):
        raise ValueError(f"chat kind {kind!r}: answer_language is True, False or a language code like 'en', not {answer_language!r}")


def spoken_language(words: Sequence[str]) -> str | None:
    """The language of the person's own messages (oldest first): the last one that is clear."""
    return next((language for text in reversed(words) if (language := language_of(text))), None)


def own_words(history: Iterable[dict], prompt: Any) -> list[str]:
    """What the person wrote, as far as a history and a prompt tell. A prompt in parts carries files, whose text is not the person's."""
    texts = [item.get("content") for item in history if item.get("role") == "user"]
    return [text for text in (*texts, prompt) if isinstance(text, str)]


def language_line(answer_language: bool | str, words: Sequence[str]) -> str:
    """The line for this turn; ``""`` when the kind wants none."""
    if answer_language is False:
        return ""
    if isinstance(answer_language, str):
        return f"{FIXED.format(name=_name(answer_language))} {FOR_ANOTHER_READER}"
    spoken = spoken_language(words)
    rule = NAMED.format(name=_name(spoken)) if spoken else NOT_CLEAR
    return f"{rule} {FOR_ANOTHER_READER} {HOST_WINS}"


__all__ = ["check", "language_line", "own_words", "spoken_language"]
