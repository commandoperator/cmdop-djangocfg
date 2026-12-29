"""The framework's own cards: a tool that draws one sends and changes nothing, and tells the model nothing private. The person's press does the rest.

So beside them an answer may still open web pages (`agent.web.policy`). Not for a project's cards: what their tools read and answer, only the project knows,
and it says so with `ToolMeta(public=True)`.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

_MARK = "__press_card__"
NAMES = frozenset({"request_human", "offer_request"})  # as they stand in the stored calls of a thread


def press_card[F: Callable[..., Any]](tool: F) -> F:
    setattr(tool, _MARK, True)
    return tool


def is_press_card(tool: Any) -> bool:
    return bool(getattr(getattr(tool, "function", tool), _MARK, False))


__all__ = ["NAMES", "is_press_card", "press_card"]
