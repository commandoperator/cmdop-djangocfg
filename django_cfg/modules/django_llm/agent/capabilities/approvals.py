"""A tool that needs a person's approval does not run in a chat that cannot ask for it.

A chat kind has no way to stop an answer, wait for a "yes" and go on. A tool marked ``requires_approval`` (pydantic-ai's ``Tool`` or
``ToolMeta``), or one that raises ``ApprovalRequired``, is refused instead: its body does not run, the model reads why, and the answer goes on.
Without this ``ToolMeta(requires_approval=True)`` had no effect in a chat, and the pydantic-ai flag ended the answer in an error.

To ask a person inside a chat, let the tool only prepare the action and send a card (``ui_payload``); the person's button does the rest.
"""

from __future__ import annotations

import copy
from collections.abc import Callable, Iterable
from typing import Any

from pydantic_ai import Tool
from pydantic_ai.capabilities import Hooks
from pydantic_ai.exceptions import ApprovalRequired, ToolFailed

APPROVAL_UNSUPPORTED = "approval_unsupported"


def needs_approval(tool: Any) -> bool:
    from django_cfg.modules.django_llm.agent.tools.core import get_tool_meta

    meta = get_tool_meta(getattr(tool, "function", tool))
    return bool(getattr(tool, "requires_approval", False) or (meta is not None and meta.requires_approval))


def approval_tools(tools: Iterable[Any], name_of: Callable[[Any], str]) -> list[str]:
    """Names of the tools that are marked as needing an approval."""
    return [name_of(tool) for tool in tools if needs_approval(tool)]


def callable_here(tool: Any) -> Any:
    """The tool without pydantic-ai's own approval flag: a flagged call leaves the run before any capability sees it."""
    if not (isinstance(tool, Tool) and tool.requires_approval):
        return tool
    tool = copy.copy(tool)
    tool.requires_approval = False
    return tool


def refuse_approvals_capability(names: Iterable[str]) -> Hooks[Any]:
    """Refuses a call of `names`, and of any tool that asks for an approval while it runs."""
    refused = frozenset(names)

    def refusal(name: str) -> ToolFailed:
        return ToolFailed(
            f"{APPROVAL_UNSUPPORTED}: {name} was not run. It needs a person's approval, and this chat cannot ask for one. "
            "Do not call it again; tell the user that it was not done here."
        )

    async def refuse(ctx: Any, *, call: Any, tool_def: Any, args: Any, handler: Any) -> Any:
        if call.tool_name in refused:
            raise refusal(call.tool_name)
        try:
            return await handler(args)
        except ApprovalRequired:
            raise refusal(call.tool_name) from None

    return Hooks(tool_execute=refuse)


__all__ = ["APPROVAL_UNSUPPORTED", "approval_tools", "callable_here", "needs_approval", "refuse_approvals_capability"]
