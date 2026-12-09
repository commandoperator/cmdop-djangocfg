"""UI payloads — typed structured data attached to tool returns
for the frontend to render product widgets.

This is the public 'UI side channel' that streaming.py drains and
emits as `ui_payload` SSE frames. Tool functions populate it via the
``ToolReturnPart.metadata`` field (pydantic-ai convention — same
pattern used by Vercel AI SDK's Generative UI adapter, see
``pydantic_ai/ui/vercel_ai/_utils.py:iter_metadata_chunks``).

Decoupled from the ``tool_call`` / ``tool_result`` debug events:
- Tool events leak tool names + raw args + raw results — gated to
  admin / dev (see ``streaming.py:expose_tool_events``).
- UI payloads carry **only** what the frontend needs to render a
  widget — safe to ship on prod public chat unconditionally.

To show a widget, a tool returns ``ToolReturn(return_value=..., metadata=UiPayload("kind", {...}))``
and the run registers the kinds it allows (``ChatKind.payload_kinds``, ``stream_agent_run(payload_kinds=)``).
The framework's own blocks have builders (``agent.chat.objects``: ``objects_payload``, ``compare_payload``,
``breakdown_payload``). A host that prefers typed models passes its classes in ``payload_types=``
(or ``deps.ui_payload_types``); a model needs a ``kind`` field. Nothing is recognised by default.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal

from pydantic import BaseModel, Field


# ---------------------------------------------------------------------------
# Open payload
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class UiPayload:
    """An open ``ui_payload``: any ``kind`` string and any JSON ``data``.

    The closed union above is for the one product it was written for. A host with its own
    cards registers the *kinds* it allows (``stream_agent_run(payload_kinds=...)``,
    ``ChatKind.payload_kinds``) and has its tools return::

        ToolReturn(return_value="...", metadata=UiPayload("json_patch", {"ops": [...]}))

    Only a registered kind reaches the wire; any other is dropped and logged. The widget draws
    a payload by ``kind``, so the host owns both ends of the shape.
    """

    kind: str
    data: Any = field(default_factory=dict)


# ---------------------------------------------------------------------------
# Directive side channel
# ---------------------------------------------------------------------------
#
# Distinct from the UI-payload union above: a directive does not render a
# product widget, it points the user at an on-screen element. It rides the
# SAME ``ToolReturnPart.metadata`` plumbing — the streaming runtime drains
# it the same way ``_iter_ui_payloads`` drains widgets — but is emitted as
# a ``directive`` SSE frame, not a ``ui_payload`` one.
#
# Why a tool, not a free-text marker: the ``point_at_elements`` tool gets
# schema-validated args from pydantic-ai's constrained tool-call decoding,
# so the model can no longer hallucinate malformed JSON in prose. And
# because the directive is a tool call (never reply text), nothing leaks
# into persisted history — the model cannot copy a prior bad example.


class DirectivePayload(BaseModel):
    """A validated batch of ``point`` directives for the user's screen.

    Carried on ``ToolReturnPart.metadata`` by the ``point_at_elements``
    tool. ``directives`` holds clean dicts already validated against the
    page snapshot's known refs — the streaming runtime ships them
    verbatim inside a ``DirectiveEvent`` (wire shape unchanged, so the
    frontend directive overlay needs no change).
    """

    directives: list[dict]


__all__ = [
    "UiPayload",
    "DirectivePayload",
]
