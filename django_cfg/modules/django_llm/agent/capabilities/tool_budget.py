"""How many tool calls one answer may make, and an answer at that limit instead of an error.

pydantic-ai's own `tool_calls_limit` looks at a whole step: a model that asks for twelve searches at once under a limit of five gets
none of them, the run ends in an error, and the same question ends the same way every time. Here the first five run; the others come back
as "not run", and the model answers with what it has.

At the limit, and at the softer one before it, the tools stay in the request and may not be called (`tool_choice: none`), with a line that
says so. Taking them out of the request left a model that wanted one more search writing the call into its answer as text.
"""

from __future__ import annotations

import logging
from dataclasses import replace
from typing import Any

from pydantic_ai.capabilities import AbstractCapability
from pydantic_ai.exceptions import ToolFailed
from pydantic_ai.messages import ModelRequest, OperatorSource, OperatorText
from pydantic_ai.settings import ModelSettings, ToolOrOutput
from pydantic_ai_harness.wrap_up_at_limits import WrapUpPart

logger = logging.getLogger(__name__)

TOOL_LIMIT = "tool_limit"
ANSWER_NOW = (
    "No more tools can be called for this answer. Answer the user now, in words, with what you have, and say plainly what you did not look up "
    "or do. Never write a tool call as text."
)
LEFT_OUT = "{n} of the {m} tool calls you asked for were not run. Say so, name what they were for, and do not give the answer as complete."


class ToolBudget(AbstractCapability[Any]):
    """For one run: `soft` calls, then the model is asked for the answer; never more than `hard` calls run."""

    def __init__(self, *, soft: int | None = None, hard: int | None = None) -> None:
        self.soft = soft
        self.hard = hard
        self.asked = 0  # those not run count too: the model has had its turn

    async def wrap_tool_execute(self, ctx, *, call, tool_def, args, handler):
        self.asked += 1
        if self.hard is not None and self.asked > self.hard:
            logger.warning("[tool_budget] %s not run: call %d of at most %d", call.tool_name, self.asked, self.hard)
            raise ToolFailed(
                f"{TOOL_LIMIT}: not run. One answer may make {self.hard} tool calls, and they are used up. "
                "Tell the user that this one was not looked up or done."
            )
        return await handler(args)

    async def before_model_request(self, ctx, request_context):
        limits = [limit for limit in (self.soft, self.hard) if limit is not None]
        messages = request_context.messages
        if not limits or self.asked < min(limits) or not messages or not isinstance(messages[-1], ModelRequest):
            return request_context
        left_out = self.asked - self.hard if self.hard is not None else 0
        prompt = f"{ANSWER_NOW} {LEFT_OUT.format(n=left_out, m=self.asked)}" if left_out > 0 else ANSWER_NOW
        ctx.enqueue(WrapUpPart(content=OperatorText(prompt), source=OperatorSource(), scope="request", limit="tool_calls_limit"))
        settings = ModelSettings(**(request_context.model_settings or {}))
        settings["tool_choice"] = ToolOrOutput(function_tools=[]) if request_context.model_request_parameters.output_tools else "none"
        return replace(request_context, model_settings=settings)


__all__ = ["ANSWER_NOW", "LEFT_OUT", "TOOL_LIMIT", "ToolBudget"]
