"""An answer is said once around a card.

A model often writes its answer beside the call of a tool that only draws a card, reads the tool's result, and writes the same
answer again. Instructions do not stop it. A tool marked with ``closes_answer`` ends the answer when the words are already there:

    @closes_answer
    async def offer_viewing(ctx, listing: str) -> ToolReturn: ...

The next model request is skipped only when every tool of the last response is marked, all of them succeeded, and that response
has text. A marked tool that drew nothing this time says so with `metadata=NO_CARD`. So a tool whose result the model still has to read must not be marked, and an unmarked tool beside it wins.
"""

from __future__ import annotations

from collections.abc import Callable, Iterable
from typing import Any

from pydantic_ai.capabilities import Hooks
from pydantic_ai.messages import ModelRequest, ModelResponse, TextPart, ToolReturnPart

_MARK = "__closes_answer__"
NO_CARD = {"card": False}  # `ToolReturn(metadata=NO_CARD)`: nothing was drawn this time, the model has to say why


def closes_answer[F: Callable[..., Any]](tool: F) -> F:
    """Mark a tool that only shows a card: its result tells the model nothing it has to answer to."""
    setattr(tool, _MARK, True)
    return tool


def closing_tool_names(tools: Iterable[Any], name_of: Callable[[Any], str]) -> frozenset[str]:
    return frozenset(name_of(tool) for tool in tools if getattr(getattr(tool, "function", tool), _MARK, False))


def answered_already(messages: list[Any], closing: frozenset[str]) -> str:
    """What the last response said, when it called nothing but closing tools and all of them succeeded; else ``""``."""
    if len(messages) < 2 or not isinstance(messages[-1], ModelRequest) or not isinstance(messages[-2], ModelResponse):
        return ""
    results = messages[-1].parts
    if not results or not all(isinstance(p, ToolReturnPart) and p.tool_name in closing and p.outcome == "success" and p.metadata != NO_CARD for p in results):
        return ""
    said = "".join(p.content for p in messages[-2].parts if isinstance(p, TextPart))
    return said if said.strip() else ""


def closing_tools_capability(closing: frozenset[str]) -> Hooks[Any]:
    async def skip(ctx: Any, request_context: Any) -> Any:
        said = answered_already(request_context.messages, closing)
        if said and (output := next(iter(ctx.output_tools), None)):
            # The run ends with the words already streamed; nothing is sent to the model or to the reader again.
            await ctx.submit_output(output, {"response": said})
        return request_context

    return Hooks(before_model_request=skip)


__all__ = ["NO_CARD", "answered_already", "closes_answer", "closing_tool_names", "closing_tools_capability"]
