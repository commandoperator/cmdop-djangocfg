"""Project-wide pydantic-ai capabilities.

Hooks-based extensions registered with every ``ChatAgent``. Each
capability solves one cross-cutting concern that we don't want to
sprinkle across 30+ tool definitions.

Currently provides:

- ``lenient_json_args_capability()`` — a ``before_tool_validate`` hook
  that JSON-decodes any string args that look like JSON arrays/objects.
  Cheap LLMs (Qwen/DeepSeek/Llama) routinely send list/dict params as
  ``"[\\"x\\"]"`` instead of ``["x"]``; pydantic ``ValidationError``s
  then exhaust ``retries`` and the run aborts. Decoding upfront fixes
  this once for every tool.

- ``intent_router_capability(history)`` — a ``prepare_tools`` hook
  that filters the ~30-tool admin surface down to ~5–10 tools
  matched to the user's latest message. Flash-class models drown in
  the full list and pattern-match the wrong tool; a smaller schema
  focuses the choice and is also cheaper (fewer tokens per turn).

Each concern lives in its own module:

- ``lenient_json_args`` — JSON-string arg coercion.
- ``intent_router`` — keyword → tool-bucket surface filtering.
- ``per_turn_call_cap`` — per-turn call-count guard.
- ``loops`` — an agent that repeats itself is told so (Pydantic AI Harness ``DetectLoops``) and answers before a limit ends it.
- ``silence`` — a model that says nothing after its tools did the work does not turn it into an error.
- ``failed_actions`` — an action that failed is never left standing as done (``@changes_data``).
- ``tool_budget`` — how many tool calls one answer may make; at the limit it answers.
- ``tool_guard`` — a time limit per tool call, and a failed tool becomes a readable failure instead of ending the answer.
- ``approvals`` — a tool that needs a person's approval is refused where nobody can be asked.
- ``usage_tally`` — counts the tokens of every finished model request, so a run that ends early still books what it spent.
"""

from __future__ import annotations

from .approvals import approval_tools, callable_here, refuse_approvals_capability
from .assembler import CapabilitySpec, build_capabilities
from .bad_arguments import bad_arguments_capability
from .failed_actions import changes_data
from .intent_router import intent_router_capability
from .lenient_json_args import lenient_json_args_capability
from .loops import loop_capabilities
from .per_turn_call_cap import per_turn_call_cap_capability
from .tool_budget import ToolBudget
from .tool_guard import tool_guard_capability
from .usage_tally import usage_tally_capability

__all__ = [
    "approval_tools",
    "callable_here",
    "refuse_approvals_capability",
    "bad_arguments_capability",
    "build_capabilities",
    "CapabilitySpec",
    "changes_data",
    "lenient_json_args_capability",
    "intent_router_capability",
    "per_turn_call_cap_capability",
    "tool_guard_capability",
    "usage_tally_capability",
]
