"""Which answer of a chat may open web pages.

A page is a stranger's text, and each link that an agent follows tells the stranger something. So the web stands only beside what may be known to
anybody. That is decided for each answer, because the tools are made for each answer, and the reason goes to the log.
"""

from __future__ import annotations

from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass
from typing import Any

from .stored import WEB_TOOLS

#: The switch for everybody: whether the ready chat of a project that says nothing (`ChatConfig(web=None)`) opens web pages.
#: Off until it is measured on our cheap models: 30 tasks, the right page in 24 of them, no claim about a page that was not read
#: (`@dev/active/agent-web-reader/PLAN.md`, step W3b). `apps/tools/chat/tests/test_web_policy.py` tests both positions.
ON_BY_DEFAULT = False

_READS = frozenset({"read", "kb_read", "profile", "url_builder", "outbound_query"})


@dataclass(frozen=True)
class WebTurn:
    """What the stored thread says, read when the turn begins."""

    thread: str  # names the thread in the shared cache
    user: Any = None
    words: tuple[str, ...] = ()  # every message of the person, oldest first; never a file, the open page, a tool's result or an answer
    called: frozenset[str] = frozenset()  # every tool that an answer of this thread has called, also a cancelled one's
    read_before: bool = False  # an answer of this thread has read a page
    files: bool = False
    visitor: bool = False
    code: bool = False  # an answer of this thread found something like a code in it


def holds_a_code_anywhere(turn: WebTurn, history: Iterable[dict]) -> bool:
    """Whether the model can see something like a code in this thread: then a page's links get no numbers. The person's own words, and the answers that were
    given without the web tools: such an answer may have read the open page, the person's facts or a tool. One given beside the web tools had
    only what anybody may know, the person's words, and pages; its own part are the notes about sent cards, which name a reference."""
    from .codes import holds_a_code

    if turn.code or any(map(holds_a_code, turn.words)):
        return True
    for item in history:
        text = str(item.get("content") or "") if item.get("role") == "assistant" else ""
        if item.get("beside_the_web"):
            text = "\n".join(line for line in text.splitlines() if line.startswith("[System note:"))
        if holds_a_code(text):
            return True
    return False


def why_not(
    turn: WebTurn, tools: Sequence[Any], name_of: Callable[[Any], str], *, kb: Any = None, capabilities: Iterable[Any] = (), paid: bool = False,
) -> str:
    """Why this answer gets no web tools; `""` when it does."""
    from .fetch import why_closed

    if paid:
        return "the chat runs under an approved budget"
    if turn.visitor:
        return "the person is not signed in"
    if turn.files:
        return "the thread holds a file"
    if kb is not None and not kb.public:
        return "the knowledge base is not said to be public"
    for tool in tools:
        if name_of(tool) in WEB_TOOLS:
            return f"the kind has a tool {name_of(tool)} of its own"
        if not _harmless(tool):
            return f"the tool {name_of(tool)} is not said to be public and read-only"
    if any(map(_brings_tools, capabilities)):
        return "a capability of the kind brings or wraps tools, and nobody has looked at them"
    known = {name_of(tool) for tool in tools} | (set(kb.tool_names()) if kb is not None else set())
    if private := sorted(turn.called - known - _always_harmless()):
        return f"the thread has called {private[0]}, which may have read something private"
    return why_closed()


def _always_harmless() -> set[str]:
    """Names that stay harmless when the tool is not there this time: the profile, the framework's cards."""
    from django_cfg.modules.django_llm.agent.chat.profile import TOOL_NAME

    from ..capabilities.press_cards import NAMES

    return {TOOL_NAME, *NAMES}


def _harmless(tool: Any) -> bool:
    from ..capabilities.failed_actions import changing_tools
    from ..capabilities.press_cards import is_press_card
    from ..tools.core import get_tool_meta

    if is_press_card(tool):
        return True
    meta = get_tool_meta(getattr(tool, "function", tool))
    if meta is None or not meta.public or meta.category not in _READS or meta.requires_approval or meta.customer_visible:
        return False
    return not changing_tools([tool], lambda _: "", {})


def _brings_tools(capability: Any) -> bool:
    """Also one that wraps the tools: code mode offers a single tool and keeps all others inside it."""
    from pydantic_ai.toolsets import FunctionToolset

    probe = FunctionToolset()
    try:
        return capability.get_toolset() is not None or bool(capability.get_native_tools()) or capability.get_wrapper_toolset(probe) not in (None, probe)
    except Exception:  # noqa: BLE001 - what cannot be asked may bring anything
        return True


__all__ = ["ON_BY_DEFAULT", "WebTurn", "holds_a_code_anywhere", "why_not"]
