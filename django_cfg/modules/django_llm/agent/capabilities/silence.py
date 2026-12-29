"""A model that says nothing after its tools have done the work does not turn that work into an error.

Cheap models call a tool that draws a card and then end with an empty message. pydantic-ai asks the same model again and at last raises
"Exceeded maximum output retries", and the person reads an error under a card that is there. Here a silent response means:

* a tool of this run showed something, or changed something and nothing that changes data failed: the answer ends as it is, nobody is asked again;
* otherwise (the tools only read, or none ran) silence is no answer: the next model of the chain is asked, once, and stays for the rest of
  the run. Without a next one the same model is asked. Silent again: the run fails.

A response cut off by `max_tokens` or refused by a content filter is not silence, and pydantic-ai ends the run as before.
"""

from __future__ import annotations

import logging
from collections.abc import Callable, Collection
from dataclasses import replace
from typing import Any

from pydantic_ai.capabilities import AbstractCapability, CapabilityOrdering
from pydantic_ai.exceptions import ModelRetry, UnexpectedModelBehavior
from pydantic_ai.messages import ModelRequest, ModelResponse, TextPart, ThinkingPart, ToolReturnPart
from pydantic_ai.models import Model
from pydantic_ai.models.fallback import FallbackModel

from django_cfg.modules.django_llm.agent.capabilities.failed_actions import Outcome, outcome_of

logger = logging.getLogger(__name__)

#: What the person reads when something was changed and nothing on the page shows it. The languages of the chat widget.
DONE = {
    "en": "Done.", "ru": "Готово.", "ko": "완료되었습니다.", "ja": "完了しました。", "de": "Erledigt.", "fr": "C'est fait.", "zh": "已完成。", "it": "Fatto.",
    "es": "Listo.", "nl": "Gedaan.", "tr": "Tamamlandı.", "pt": "Pronto.", "pl": "Gotowe.", "sv": "Klart.", "no": "Utført.", "nb": "Utført.",
    "nn": "Utført.", "da": "Udført.",
}


def done_in(language: str) -> str:
    return DONE.get(language.lower().replace("_", "-").split("-")[0], DONE["en"])


def is_silent(response: ModelResponse) -> bool:
    """No words and no tool call; thinking is neither."""
    if response.finish_reason in ("length", "content_filter"):
        return False
    return all(isinstance(p, ThinkingPart) or (isinstance(p, TextPart) and not p.content.strip()) for p in response.parts)


def _text_output(ctx: Any) -> str | None:
    """The output that takes plain text. None for an agent with structured output only: there silence is pydantic-ai's to judge."""
    return next((name for name, tool in ctx.output_tools.items() if set(tool.parameters_json_schema.get("properties", ())) == {"response"}), None)


def _next_model(model: Model, response: ModelResponse) -> Model | None:
    """What is left of the chain after the model that answered `response`; None when it was the last."""
    if not isinstance(model, FallbackModel):
        return None
    from django_cfg.modules.django_llm.agent.runtime.model_builder import is_malformed_response

    rest = model.models[len(response.failed_attempts or ()) + 1:]
    if len(rest) < 2:
        return rest[0] if rest else None
    return FallbackModel(*rest, fallback_on=is_malformed_response)


class SilentAnswer(AbstractCapability[Any]):
    """For one run. `shows(part)`: does this result reach the person? `changing`: names of the tools that change something."""

    def __init__(self, *, shows: Callable[[ToolReturnPart], bool], changing: Collection[str] = ()) -> None:
        self.shows = shows
        self.changing = frozenset(changing)
        self.shown = False
        self.changes: dict[str, Outcome] = {}  # the latest outcome of each changing tool
        self.asked_again = False
        self.model: Model | None = None  # the one that took over
        self.ended = False  # the answer ended without words, on purpose

    @property
    def worked(self) -> bool:
        return self.shown or (bool(self.changes) and all(outcome is Outcome.DONE for outcome in self.changes.values()))

    def get_ordering(self) -> CapabilityOrdering:
        return CapabilityOrdering(position="outermost")  # its failure comes after the others have counted the request (`usage_tally`)

    async def before_model_request(self, ctx, request_context):
        messages = request_context.messages
        if messages and isinstance(messages[-1], ModelRequest):
            for part in messages[-1].parts:
                self._read(part)
        return request_context if self.model is None else replace(request_context, model=self.model)

    def _read(self, part: Any) -> None:
        if isinstance(part, ToolReturnPart) and part.outcome == "success" and self.shows(part):
            self.shown = True
        if getattr(part, "tool_name", None) in self.changing:
            self.changes[part.tool_name] = Outcome.WAITING if _is_proposal(part) else outcome_of(part)

    async def after_model_request(self, ctx, *, request_context, response):
        output = _text_output(ctx)
        if output is None or not is_silent(response):
            return response
        name = response.model_name or "unknown"
        if self.worked:
            logger.warning("[silence] %s said nothing after its tools had done the work; the answer ends without words", name)
            await ctx.submit_output(output, {"response": ""})
            self.ended = True
            return response
        if self.asked_again:
            logger.warning("[silence] %s said nothing either; the run fails", name)
            raise UnexpectedModelBehavior("The model said nothing, twice.")
        self.asked_again = True
        self.model = _next_model(request_context.model, response)
        logger.warning("[silence] %s said nothing; asking %s", name, "it once more" if self.model is None else self.model.model_name)
        if any(isinstance(part, TextPart) and part.content for part in response.parts):
            raise ModelRetry("Your answer was empty. Answer the user in words.")  # blanks pass for an answer with pydantic-ai
        return response


def _is_proposal(part: Any) -> bool:
    """A staged action waits for the person's word: to call it done would be false."""
    from django_cfg.modules.django_llm.agent.runtime.runner import extract_confirmation_token

    return extract_confirmation_token(getattr(part, "content", None)) is not None


__all__ = ["DONE", "SilentAnswer", "done_in", "is_silent"]
