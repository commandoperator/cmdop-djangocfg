"""An action that failed is never left standing as done.

A model sometimes writes "your request is sent" although the tool that sends it has just failed. For the tools that change something:

1. right after the failure the model is told, in the same request, that nothing was done and that it has to say so;
2. whatever it then writes, the chat adds its own line ("Not done: ..."), as a `not_done` payload. No words are compared, so it works in
   every language.

A tool counts when it is marked with ``changes_data`` or its ``ToolMeta.category`` changes something. What its result means (`Outcome`):

* **failed**: an exception, bad arguments, a call over the limit, or a result that says so, ``{"error": ...}`` or ``{"ok": false}``. Plain text
  is taken as a success: a line about something that was done is as bad as silence.
* **uncertain**: a timeout or a connection that broke, or ``{"error": ..., "uncertain": true}``. The send may have gone out, so the line says
  "Not certain whether it was done"; "not done" would make a person send twice. A later failure does not make it certain.
* **waiting**: the person has not confirmed yet, or said no, or the tool asked the model for another call (``ModelRetry``), or the result says
  ``{"waiting": true}``. No line; the model is told that it is not done yet.

A later success of the same tool settles all of them.
"""

from __future__ import annotations

import json
import re
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass
from enum import StrEnum
from typing import Any

from pydantic_ai.capabilities import AbstractCapability
from pydantic_ai.messages import InstructionCapabilityPart, ModelRequest, OperatorSource, OperatorText

from django_cfg.modules.django_llm.agent.capabilities.tool_guard import TOOL_ERROR, TOOL_TIMEOUT

NOT_DONE = "not_done"
CHANGING = frozenset({"mutation", "outbound_propose", "outbound_confirm", "outbound_cancel"})
_MARK = "__changes_data__"


def changes_data[F: Callable[..., Any]](tool: F | None = None, *, label: str = "") -> Any:
    """Mark a tool that changes something for the user: sends, books, saves. `label` names it in the line under the answer ("Viewing request")."""

    def mark(fn: F) -> F:
        setattr(fn, _MARK, label)
        return fn

    return mark if tool is None else mark(tool)


def changing_tools(tools: Iterable[Any], name_of: Callable[[Any], str], categories: Mapping[str, str]) -> dict[str, str]:
    """`{tool name: label}` of the tools that change something; the label is empty where none was given."""
    found: dict[str, str] = {}
    for tool in tools:
        name, label = name_of(tool), getattr(getattr(tool, "function", tool), _MARK, None)
        if label is not None or categories.get(name) in CHANGING:
            found[name] = label or ""
    return found


class Outcome(StrEnum):
    DONE = "done"
    FAILED = "failed"
    UNCERTAIN = "uncertain"
    WAITING = "waiting"


#: Exception names (as `tool_guard` writes them) after which the other side may have done its part.
_BROKEN_OFF = re.compile(r"Timeout|TimedOut|ReadError|RemoteProtocol|Disconnect|ConnectionReset|BrokenPipe")


def _said(content: Any) -> Mapping[str, Any]:
    """The mapping a result holds: as it is, as JSON, as JSON inside `untrusted(...)`, or the raw half of a `BaseTool` result."""
    if isinstance(content, str):
        from django_cfg.modules.django_llm.agent.chat.kind import NOTICE
        from django_cfg.modules.django_llm.agent.tools.core._base_tool import strip_raw

        text, raw = strip_raw(content)
        text = text.strip().removeprefix(NOTICE).lstrip()
        if isinstance(raw, Mapping):
            content = raw
        elif text.startswith("{"):
            try:
                content = json.loads(text)
            except ValueError:
                return {}
    return content if isinstance(content, Mapping) else {}


def outcome_of(part: Any) -> Outcome:
    """What one tool result says about the action. Without evidence of anything else it was done."""
    result = getattr(part, "outcome", "retried")  # a RetryPromptPart has none
    if result in ("denied", "retried"):
        return Outcome.WAITING
    if result != "success":
        text = str(part.content)
        broken = text.startswith(TOOL_TIMEOUT) or (text.startswith(TOOL_ERROR) and _BROKEN_OFF.search(text))
        return Outcome.UNCERTAIN if broken or result == "interrupted" else Outcome.FAILED
    said = _said(part.content)
    if said.get("waiting"):
        return Outcome.WAITING
    if said.get("error") or said.get("ok") is False:
        return Outcome.UNCERTAIN if said.get("uncertain") else Outcome.FAILED
    return Outcome.DONE


@dataclass(kw_only=True)
class NotDonePart(InstructionCapabilityPart, namespace="django_cfg", name="not_done"):
    """What the model is told in the request that follows a failed action."""


_TOLD = {
    Outcome.FAILED: "These actions failed and changed nothing: {names}. Unless a later call succeeds, tell the user plainly that it was not done "
    "and what they can do instead.",
    Outcome.UNCERTAIN: "It is not known whether these actions went through: {names}. The connection broke or took too long, and they may have been "
    "done. Do not call them again. Tell the user that it is not certain, and how to check before trying again.",
    Outcome.WAITING: "These actions are not done yet: {names}.",
}


class FailedActions(AbstractCapability[Any]):
    """For one run: which changing tools did not end in a success. `notice()` is read when the answer is over."""

    def __init__(self, tools: Mapping[str, str]) -> None:
        self.tools = dict(tools)
        self.open: dict[str, Outcome] = {}  # failed or uncertain, in the order it happened

    def notice(self) -> dict[str, list[str]] | None:
        """The `not_done` payload: labels of what failed and of what is uncertain; None when there is nothing to say."""
        if not self.open:
            return None
        return {
            "actions": [self.tools[name] for name, outcome in self.open.items() if outcome is Outcome.FAILED],
            "uncertain": [self.tools[name] for name, outcome in self.open.items() if outcome is Outcome.UNCERTAIN],
        }

    async def before_model_request(self, ctx, request_context):
        messages = request_context.messages
        if not messages or not isinstance(messages[-1], ModelRequest):
            return request_context
        now: dict[str, Outcome] = {}
        for part in messages[-1].parts:
            name = getattr(part, "tool_name", None)
            if name not in self.tools:
                continue
            outcome = outcome_of(part)
            if outcome is Outcome.DONE:
                self.open.pop(name, None)
                now.pop(name, None)
                continue
            now[name] = outcome
            if outcome is not Outcome.WAITING and self.open.get(name) is not Outcome.UNCERTAIN:
                self.open[name] = outcome
        for name in now:
            now[name] = self.open.get(name, now[name])  # what was uncertain stays so
        if now:
            lines = [
                text.format(names=", ".join(name for name, outcome in now.items() if outcome is wanted))
                for wanted, text in _TOLD.items() if wanted in now.values()
            ]
            ctx.enqueue(NotDonePart(
                content=OperatorText(" ".join([*lines, "Never say or suggest that they were done."])),
                source=OperatorSource(), scope="request",
            ))
        return request_context


__all__ = ["NOT_DONE", "FailedActions", "Outcome", "changes_data", "changing_tools", "outcome_of"]
