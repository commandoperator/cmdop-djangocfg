"""The last look before each request to the model: a page and a tool that nobody has judged never stand in one request.

`policy.why_not` decides when the run is put together. A capability can still add, wrap or replace tools after that, for each request. What the model is
really offered is known here only. An unknown tool closes the web for the rest of the answer and takes the pages out of what the model reads.
"""

from __future__ import annotations

import logging
from collections.abc import Iterable
from dataclasses import replace
from typing import Any

from pydantic_ai.capabilities import AbstractCapability
from pydantic_ai.messages import ModelRequest, ToolReturnPart

from .session import WebSession
from .stored import holds_a_page

log = logging.getLogger(__name__)

TAKEN_OUT = "The text of a web page was taken out here: it does not stand beside this chat's other tools."


class WebAlone(AbstractCapability[Any]):
    def __init__(self, session: WebSession, known: Iterable[str]) -> None:
        self._session = session
        self._known = frozenset(known)

    async def before_model_request(self, ctx: Any, request_context: Any) -> Any:
        offered = request_context.model_request_parameters
        unknown = [tool.name for tool in offered.function_tools if tool.name not in self._known] + [type(tool).__name__ for tool in offered.native_tools]
        if not unknown and not self._session.closed:
            return request_context
        if not self._session.closed:
            log.warning("web pages are closed for this answer: the model is offered %s, which nobody has said to be public", unknown[0])
            self._session.closed = True
        return replace(request_context, messages=[_without_pages(message) for message in request_context.messages])


def _without_pages(message: Any) -> Any:
    if not isinstance(message, ModelRequest) or not any(isinstance(part, ToolReturnPart) and holds_a_page(part.content) for part in message.parts):
        return message
    return replace(message, parts=[replace(part, content=TAKEN_OUT) if isinstance(part, ToolReturnPart) and holds_a_page(part.content) else part for part in message.parts])


__all__ = ["TAKEN_OUT", "WebAlone"]
