"""Bad tool arguments end the call, never the answer.

pydantic-ai sends a validation error back to the model as a retry while the tool has retries left. On the last one it raises
``UnexpectedModelBehavior`` ("exceeded max retries count"), and the whole answer dies. With ``retries=0`` that happens on
the first extra key or a wrong-case enum. The user then sees "Couldn't get an answer" and nothing else (a project, 2026-12-08).

This capability takes over only that last failure. ``on_tool_validate_error`` remembers what was wrong for the call.
``before_tool_execute`` then raises ``ToolFailed("bad_tool_args: ...")`` instead of running the tool. The model reads a
failed tool result that names the fields and the allowed values, and answers in words or asks the user. Earlier
failures still go back as ordinary retries, so a model that can fix its call still does.
"""

from __future__ import annotations

import logging
from typing import Any

from pydantic import ValidationError
from pydantic_ai.capabilities import Hooks
from pydantic_ai.exceptions import ToolFailed

logger = logging.getLogger(__name__)

BAD_TOOL_ARGS = "bad_tool_args"
_MAX_ERRORS = 5


def describe(name: str, error: BaseException, attempts: int) -> str:
    """What the model reads: the fields, pydantic's message (which lists allowed values), and what to do instead."""
    if isinstance(error, ValidationError):
        parts = []
        for item in error.errors(include_url=False, include_input=False)[:_MAX_ERRORS]:
            where = ".".join(str(p) for p in item.get("loc", ())) or "arguments"
            parts.append(f"{where}: {item.get('msg', 'invalid')}")
        detail = "; ".join(parts) or "invalid arguments"
    else:  # ModelRetry from a custom validator: its message is written for the model
        detail = str(error)[:500] or "invalid arguments"
    tries = "once" if attempts <= 1 else f"{attempts} times"
    return (
        f"{BAD_TOOL_ARGS}: {name} refused its arguments {tries} ({detail}). Do not call {name} again with the same "
        "arguments in this answer. Answer the user in words: say what you could not look up, or ask them what they meant."
    )


def bad_arguments_capability() -> Hooks[Any]:
    """One per run (it keeps the failed calls of that run)."""
    failed: dict[str, str] = {}

    async def on_error(ctx: Any, *, call: Any, tool_def: Any, args: Any, error: Any) -> dict[str, Any]:
        retry = getattr(ctx, "retry", 0) or 0
        max_retries = getattr(ctx, "max_retries", 0) or 0
        if retry < max_retries:
            raise error  # the model still has a retry: let it fix the call
        failed[call.tool_call_id] = describe(call.tool_name, error, retry + 1)
        logger.warning("[bad_tool_args] %s: arguments refused on the last attempt; the model answers without it", call.tool_name)
        return {}

    async def before_execute(ctx: Any, *, call: Any, tool_def: Any, args: dict[str, Any]) -> dict[str, Any]:
        message = failed.pop(call.tool_call_id, None)
        if message is not None:
            raise ToolFailed(message)
        return args

    return Hooks(tool_validate_error=on_error, before_tool_execute=before_execute)
