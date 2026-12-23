"""How much of a long conversation the model is given."""

from __future__ import annotations

import json


def _size(value: object) -> int:
    return len(value) if isinstance(value, str) else len(json.dumps(value, default=str, ensure_ascii=False))


def fit_history(items: list[dict], budget: int | None) -> list[dict]:
    """The newest `items` that fit into `budget` characters, oldest first.

    The tool calls of an answer go before its words, and nothing older is kept after something newer was left out, so the model
    never reads a conversation with a hole in it. The newest message stays whatever its size: the question may be about it.
    Attached files are not counted; they have limits of their own.
    """
    if budget is None:
        return items
    kept: list[dict] = []
    left = budget
    for item in reversed(items):
        words = _size(item.get("content") or "")
        calls = _size(item["tool_calls"]) if item.get("tool_calls") else 0
        if words > left and kept:
            break
        if calls and words + calls > left:
            item, calls = {key: value for key, value in item.items() if key != "tool_calls"}, 0
        kept.append(item)
        left -= words + calls
    return kept[::-1]


__all__ = ["fit_history"]
