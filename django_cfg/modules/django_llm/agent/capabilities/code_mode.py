"""Read-only CodeMode integration using the upstream Harness runtime.

The host explicitly selects read callables and retains responsibility for
their permissions and data projection. The sandbox is not a business
authorization layer. Native CodeMode owns execution, tool-call accounting,
resource bounds and type checking; no private REPL override is needed.

Only ordinary, non-deferred function tools in the host allowlist may be
folded into code. Confirmed actions stay native. No mounts, environment,
host modules, speculation, remote sandbox or final-output functions.
"""

from __future__ import annotations

from collections.abc import Iterator, Sequence
from dataclasses import dataclass, field
from typing import Any

from pydantic_ai_harness.code_mode import CodeMode


SANDBOX_LANGUAGE_NOTES = (
    " Import date or datetime explicitly before using the clock."
    " Call only the read functions listed in the sandbox catalog,"
    " using their declared signatures. Do not invent module or tool names."
)


def _reads_only_note(write_tools: Sequence[str] | None) -> str:
    examples = ""
    if write_tools:
        examples = " (for example " + ", ".join(f"`{name}`" for name in write_tools[:4]) + ")"
    return (
        f"Reads only. Write tools{examples} are unavailable in run_code."
        " Use the ordinary native tool and its required approval for a write."
    )


def _sandbox_notes(write_tools: Sequence[str] | None) -> str:
    return _reads_only_note(write_tools) + SANDBOX_LANGUAGE_NOTES


@dataclass
class _ReadCodeMode(CodeMode):
    """Retain the host's instruction examples via the public capability hook."""

    write_tool_names: tuple[str, ...] = field(default=(), kw_only=True)

    def get_instructions(self):
        return _sandbox_notes(self.write_tool_names)


def _clock_only_os(*, name: str, args: Any, kwargs: Any, **_: Any) -> Any:
    """Answer only the existing wall-clock operations, never host files or env."""
    from datetime import date, datetime
    from pydantic_monty import NOT_HANDLED

    if name == "date.today":
        return date.today()
    if name == "datetime.now":
        return datetime.now()
    return NOT_HANDLED


def build_code_mode_capability(
    *,
    tool_names: Sequence[str] | None = None,
    write_tool_names: Sequence[str] | None = None,
) -> CodeMode:
    """Use the explicit host read allowlist; no framework product defaults.

    The new upstream runtime reserves nested-call budgets before dispatch.
    The finite 20-second snippet, 256 MiB heap and 1000 host-interaction
    backstops are enforced by Monty. The previous allocation counter no
    longer exists in Monty 1.x; these bounds are not an allocation-count
    equivalence claim. The existing run-wide UsageLimits remain independent.
    """
    reads = frozenset(tool_names or ())
    writes = tuple(write_tool_names or ())
    if not reads:
        raise ValueError("CodeMode requires an explicit nonempty host read allowlist.")
    if reads.intersection(writes):
        raise ValueError("CodeMode read and write tool allowlists overlap.")

    def selected_read(ctx, tool_def):
        # Explicit names alone would allow unapproved/external tools in the
        # upstream selector. Require the normal non-deferred function kind.
        return (
            tool_def.name in reads
            and tool_def.kind == "function"
            and not tool_def.defer
        )

    return _ReadCodeMode(
        tools=selected_read,
        write_tool_names=writes,
        max_retries=3,
        max_tool_calls=100,
        resource_limits={
            "max_duration_seconds": 20.0,
            "max_memory": 256 * 1024 * 1024,
            "max_suspensions": 1000,
        },
        os_access=_clock_only_os,
        dynamic_catalog=False,
        eager=False,
        speculate=None,
        allow_final_output=False,
    )


def iter_sandboxed_calls(part: object) -> Iterator[tuple[str, str, Any]]:
    """Yield the (call, return) pairs a ``run_code`` execution made inside the sandbox.

    ``CodeMode`` folds N reads into one ``run_code`` call, so the model issues no
    native tool call for any of them -- they happen inside Monty. Anything that
    reconstructs "which tools ran" from the message history therefore sees only
    ``run_code`` and concludes, wrongly, that the agent did nothing.

    On a completed snippet, the harness attaches nested calls and returns to
    ``run_code`` ``ToolReturnPart.metadata`` as
    ``{'code_mode': True, 'tool_calls': {...}, 'tool_returns': {...}}``, keyed by
    ``tool_call_id`` This unwraps that. A retry or run-ending error may have no return metadata;
    the existing execution TraceCapability records actual nested tool hooks.

    It lives here, next to the capability whose metadata format it reads, because
    it has two consumers in different layers -- the SSE runtime (to rebuild the
    admin UI's tool bubbles and the persisted ``ChatMessage.tool_calls``) and the
    e2e harness (to see through the sandbox when asserting on a run). Neither
    layer should own the other's copy.

    Yields ``(tool_name, args_repr, return_part)``. ``return_part`` is ``None``
    when a call raised inside the sandbox before producing a result.
    """
    meta = getattr(part, "metadata", None)
    if not isinstance(meta, dict) or not meta.get("code_mode"):
        return
    calls = meta.get("tool_calls") or {}
    returns = meta.get("tool_returns") or {}
    if not isinstance(calls, dict):
        return
    for call_id, call_part in calls.items():
        raw_args = getattr(call_part, "args", None)
        args_repr = (
            raw_args if isinstance(raw_args, str)
            else ("" if raw_args is None else str(raw_args))
        )
        yield (
            getattr(call_part, "tool_name", ""),
            args_repr,
            returns.get(call_id) if isinstance(returns, dict) else None,
        )
