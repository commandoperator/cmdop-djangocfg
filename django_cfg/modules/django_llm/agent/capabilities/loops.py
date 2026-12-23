"""An agent that goes round in circles is told so, and answers. Pydantic AI Harness does the work.

`DetectLoops` (https://pydantic.dev/docs/ai/harness/detect-loops/) sees the same call with the same result three times, two calls
in turn, or a passage repeated inside one response. `WrapUpAtLimits` turns the last request a limit allows into the answer, for a
model that does not listen; without it the run ended in an error and the person got nothing.

Here is only what a chat needs beside that: the loop is a step of the answer's trace, and visible text is not checked while it
streams, because words the reader has seen cannot be taken back (`max_tokens` bounds them).
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from typing import Any

from pydantic_ai.exceptions import ModelRetry
from pydantic_ai.messages import SystemPromptPart
from pydantic_ai_harness.detect_loops import DetectedLoop, DetectLoops
from pydantic_ai_harness.wrap_up_at_limits import WrapUpAtLimits

logger = logging.getLogger(__name__)

#: Found while one response arrives: that response is thrown away and asked for again.
_WITHIN_A_RESPONSE = frozenset({"repeated_thinking", "repeated_stream_text", "repeated_tool_args", "repeated_parallel_call"})


def loop_capabilities(on_loop: Callable[[DetectedLoop], None] | None = None) -> list[Any]:
    """For one run. ``on_loop`` hears of every loop found (the trace)."""

    async def tell(ctx: Any, loop: DetectedLoop) -> None:
        logger.warning("[loops] %s x%d: %s", loop.pattern, loop.count, ", ".join(loop.tool_names) or "no tool")
        if on_loop is not None:
            on_loop(loop)
        if loop.pattern in _WITHIN_A_RESPONSE:
            raise ModelRetry(loop.message)
        ctx.enqueue(SystemPromptPart(f"{loop.message} If you cannot, answer the user now with what you have."))

    return [DetectLoops(action=tell, stream_channels=("thinking", "tool_args")), WrapUpAtLimits()]


__all__ = ["loop_capabilities"]
