"""One answer of a chat kind as a stream of widget-wire events.

`kind_source` builds the pydantic-ai agent from a `ChatKind` and its deps (instructions, tools, token cap) and drives
`stream_agent_run` on the widget wire with the kind's limits, payload kinds and tool-output cap. It stores nothing: hand
the source to `RunDriver` (ping, wall-clock cap, shielded finalize) or to `ChatService.frames`, which also persists.

Tool calls and results are consumed here and never leave: a client sees phases, text and the payload kinds the kind
declares. The calls are captured in `out.tool_calls` for the host to store and replay.
"""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator, Sequence
from contextlib import aclosing
from datetime import datetime, timezone
from functools import lru_cache
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from django_cfg.models.django.chat import ChatProviderConfig
    from django_cfg.modules.django_llm.agent.runtime.bounded_model import BoundedAttempt
    from django_cfg.modules.django_llm.agent.web.policy import WebTurn

from asgiref.sync import sync_to_async
from pydantic_ai import Agent
from pydantic_ai.models import Model

from django_cfg.modules.django_llm.agent.bus.events import (
    DoneEvent,
    ErrorEvent,
    SSEEvent,
    TextDeltaEvent,
    UIPayloadEvent,
    UntrustedContentEvent,
)
from django_cfg.modules.django_llm.agent.capabilities.closing_tools import closing_tool_names, closing_tools_capability
from django_cfg.modules.django_llm.agent.capabilities.failed_actions import NOT_DONE, FailedActions, changing_tools
from django_cfg.modules.django_llm.agent.capabilities import approval_tools, bad_arguments_capability, callable_here, lenient_json_args_capability, loop_capabilities, refuse_approvals_capability, ToolBudget, tool_guard_capability, usage_tally_capability
from django_cfg.modules.django_llm.agent.chat.answer_language import language_line, own_words
from django_cfg.modules.django_llm.agent.chat.compaction import compactor, soft_cap
from django_cfg.modules.django_llm.agent.chat.kind import ChatKind
from django_cfg.modules.django_llm.agent.chat.right_now import Moment, moment_of, right_now_block
from django_cfg.modules.django_llm.agent.chat.turn import StoredMessage
from django_cfg.modules.django_llm.agent.runtime.cost import Pricer, PriceTable
from django_cfg.modules.django_llm.agent.runtime.errors import DEFAULT_ERROR_MESSAGES
from django_cfg.modules.django_llm.agent.runtime.limits import RunLimits
from django_cfg.modules.django_llm.agent.chat.tail import in_order
from django_cfg.modules.django_llm.agent.runtime.streaming import coerce_payloads
from django_cfg.modules.django_llm.agent.trace.capability import TraceCapability
from django_cfg.modules.django_llm.agent.trace.recorder import Recorder
from django_cfg.modules.django_llm.agent.web.addresses import written
from django_cfg.modules.django_llm.agent.web.alone import WebAlone
from django_cfg.modules.django_llm.agent.web.session import OPEN_FIRST, PersonsWords, WebSession, ids_in
from django_cfg.modules.django_llm.agent.web.shelf import Shelf
from django_cfg.modules.django_llm.agent.web.stored import read_a_page, without_pages
from django_cfg.modules.django_llm.agent.web.policy import holds_a_code_anywhere
from django_cfg.modules.django_llm.agent.web.tools import TRACE as WEB_TRACE, tools_of

log = logging.getLogger(__name__)


def _tool_name(tool: Any) -> str:
    return getattr(tool, "name", None) or getattr(tool, "__name__", "")


@lru_cache(maxsize=256)
def _say_refused(kind_name: str, names: tuple[str, ...]) -> None:
    """Once per process and kind: a mistake in the host's code, not an event of each answer."""
    log.error(
        "chat kind %r: %s needs a person's approval, and a chat cannot ask for one: the call is refused. Let the tool prepare the "
        "action and send a card whose button does it, or take the tool out of the kind.", kind_name, ", ".join(names),
    )


def tool_timeouts(tools: Sequence[Any]) -> dict[str, float]:
    """`{name: seconds}` for the tools that carry a `ToolMeta` (`@llm_tool`, `BaseTool`); the rest get `KindLimits.tool_timeout_s`."""
    from django_cfg.modules.django_llm.agent.tools.core import get_tool_meta

    found: dict[str, float] = {}
    for tool in tools:
        meta = get_tool_meta(getattr(tool, "function", tool))
        if meta is not None:
            found[_tool_name(tool)] = meta.resolved_timeout()
    return found


def tool_categories(tools: Sequence[Any]) -> dict[str, str]:
    """`{name: ToolMeta.category}` for the tools that carry a `ToolMeta`: the default role of their trace step."""
    from django_cfg.modules.django_llm.agent.tools.core import get_tool_meta

    found: dict[str, str] = {}
    for tool in tools:
        meta = get_tool_meta(getattr(tool, "function", tool))
        if meta is not None:
            found[_tool_name(tool)] = str(meta.category)
    return found


def build_model(
    chain: tuple[str, ...], *, provider: "ChatProviderConfig | None" = None,
    paid_attempt: "BoundedAttempt | None" = None, purpose: str | None = "chat",
    prices: PriceTable | None = None, task: str | None = None,
) -> Model:
    """The real model for a chain of slugs: the first, with the rest as fall-over (API errors and malformed bodies).

    Every request checks the LLM purpose pause: the `llm_purpose` scope where it runs, else `purpose` ("chat" for chat
    turns, titles and attachment reads). `task` (a kind's) sends that task's data rules with every request. A paid model carries its attempt's purpose.
    """
    from django_cfg.modules.django_llm.agent.runtime.model_builder import build_fallback_model

    if paid_attempt is None:
        return build_fallback_model(chain[0], tuple(chain[1:]), provider=provider, purpose=purpose, prices=prices, task=task)
    return build_fallback_model(chain[0], tuple(chain[1:]), provider=provider, paid_attempt=paid_attempt)


async def kind_source(
    kind: ChatKind,
    deps: Any,
    history: list[dict],
    prompt: "str | list[Any]",  # the user's text, or the text and its file parts (`attachments.delivery`)
    *,
    model: Model,
    out: Any = None,
    pricer: Pricer | None = None,
    price_timeout_s: float = 3.0,
    trace: "Recorder | None" = None,
    paid_attempt: "BoundedAttempt | None" = None,
    page: dict | None = None,
    client: Any = None,
    person: dict | None = None,
    moment: Moment | None = None,
    learner: Any = None,
    words: Sequence[str] | None = None,
    web: "WebTurn | None" = None,
) -> AsyncIterator[SSEEvent]:
    """Events of one answer, ending in exactly one `DoneEvent` or `ErrorEvent`.

    `history` is `[{role, content, tool_calls?}]` (what `ChatService.history_for_model` returns). `out` is a
    `StreamRunResult` the caller keeps to read `out.tool_calls` afterwards. `trace` is the answer's `Recorder` (the service makes
    one when `kind.trace_level > 0`): its capability sits outside the tool guard, so a timeout is a step too. `words` are the person's own
    messages, oldest first, without the text of their files: they choose the language of the answer (None: read from `history` and `prompt`). `web`: what the stored thread says about opening web pages
    (the service makes it for a kind with `web=True`); without it there are no web tools. `moment`: the clock of the turn; without one it is now, in UTC or the zone of `client`.
    """
    from django_cfg.modules.django_llm.agent.runtime.history import convert_history
    from django_cfg.modules.django_llm.agent.runtime.streaming import StreamRunResult, stream_agent_run

    from django_cfg.modules.django_llm.agent.chat.page import screen_block, screen_line, with_screen

    out = out if out is not None else StreamRunResult()
    limits = kind.limits
    reader, tainted = None, False
    try:
        from pydantic_ai.capabilities import PrepareTools, ProcessHistory

        if paid_attempt is not None:
            from django_cfg.modules.django_llm.agent.runtime.bounded_model import PaidBoundaryError, validate_paid_kind

            validate_paid_kind(paid_attempt.config, paid_attempt.provider, kind, (paid_attempt.config.rate.model,))
            if not paid_attempt.owns_model(model) or type(prompt) is not str:
                raise PaidBoundaryError("Paid chat requires its admitted text-only model.")
            # Even trusted headless callers must not replay old database
            # tool results after a collection permission changes.
            from django.apps import apps
            if apps.ready and apps.is_installed("django_cfg.apps.tools.knowledge"):
                from django_cfg.apps.tools.knowledge.service import NativeGroupKnowledgeBinding
                if type(kind.knowledge) is NativeGroupKnowledgeBinding and any(
                    item.get("tool_calls") for item in history
                ):
                    raise PaidBoundaryError("Database knowledge requires fresh tool reads.")


        extra: dict[str, Any] = {}
        caps: list[Any] = []
        actions: FailedActions | None = None
        instructions = kind.build_instructions(deps)
        tools = list(kind.build_tools(deps))
        refused = approval_tools(tools, _tool_name)
        if refused:
            _say_refused(kind.name, tuple(refused))
            tools = [callable_here(tool) for tool in tools]
        kb = None
        if kind.knowledge is not None and kind.knowledge is not False:
            from django_cfg.modules.django_llm.agent.chat import knowledge as kb_mod

            kb = await sync_to_async(kb_mod.runtime)(
                kind.knowledge, deps, question=prompt if isinstance(prompt, str) else None,
                tool_result_chars=limits.tool_result_chars,
            )
        if kb is not None:
            clash = sorted({_tool_name(t) for t in tools} & set(kb.tool_names()))
            if clash:
                raise ValueError(
                    f"chat kind {kind.name!r}: the kind's own tool(s) {', '.join(clash)} have the same name as the knowledge base's; "
                    f"set knowledge=Knowledge(tool_prefix='library_') (any other prefix) or rename the kind's tool"
                )
            instructions = f"{instructions}\n\n{kb.prompt}"  # the tree comes after the kind's own text: stable bytes, cache-friendly
            if paid_attempt is not None:
                paid_attempt.approve_tools(tools, knowledge_tools=kb.tools)
            tools += kb.tools
        elif paid_attempt is not None:
            paid_attempt.approve_tools(tools)
        own_capabilities = list(kind.capabilities(deps)) if kind.capabilities is not None else []
        spoken = own_words(history, prompt) if words is None else words  # before any line of ours goes into the prompt
        tainted = web.read_before if web is not None else any(item.get("read_a_page") or read_a_page(item.get("tool_calls")) for item in history)
        if web is not None:
            out.holds_a_code = holds_a_code_anywhere(web, history)
            reader, opened_earlier = await _web_reader(kind, web, tools, history, links=not out.holds_a_code, kb=kb, capabilities=own_capabilities, paid=paid_attempt is not None)
        if reader is None:
            history = without_pages(history)
        else:
            tools += tools_of(reader)
            out.web_tools = True
            prompt = with_screen(prompt, opened_earlier)
        # A page may not have the person's profile written: not where one can be opened, nor where the thread still repeats what one said.
        if learner is not None and paid_attempt is None and reader is None and not tainted and _tool_name(learner) not in {_tool_name(t) for t in tools}:
            tools.append(learner)  # a paid chat runs only the tools of its allowlist
        # What the person has open, who they are and what their browser says may be private: none of it stands beside a stranger's page, which could draw it
        # out by the links that the agent follows. The site's own list of links may. Tools still get the client context.
        seen = page if reader is None else {"pages": page["pages"]} if page and "pages" in page else None
        if moment is None:
            moment = await sync_to_async(moment_of)(kind.right_now, deps, datetime.now(timezone.utc), client=client)
        from django_cfg.modules.django_llm.agent.chat.page import client_block, page_block
        from django_cfg.modules.django_llm.agent.chat.person import person_block

        today = right_now_block(moment, beside_a_stranger=reader is not None)
        tail = "\n\n".join(b for b in (today, *((person_block(person), client_block(client)) if reader is None else ()), page_block(seen)) if b)
        if tail:
            instructions = f"{instructions}\n\n{tail}"  # after all that is stable: the prefix above stays cacheable
        if reader is None and (line := screen_line(page, _turn_note(kind, deps))):
            instructions = f"{instructions}\n\n{screen_block()}"
            prompt = with_screen(prompt, line)
        if tools and (line := language_line(kind.answer_language, spoken)):
            instructions = f"{instructions}\n\n{line}"  # the very last: a rule further up loses against a record in another language
        if limits.tool_calls_soft is not None and paid_attempt is not None:
            caps.append(PrepareTools(soft_cap(limits.tool_calls_soft)))
        keep = limits.keep_tool_results
        if keep is None and kb is not None:
            keep = kb.session.caps.keep_tool_results  # a kind's own setting wins over the knowledge base's
        if keep is not None or limits.tool_result_chars is not None:
            caps.append(ProcessHistory(compactor(keep, limits.tool_result_chars)))
        # A paid run keeps the library's own limit: its bounds were reviewed with it.
        budget = [ToolBudget(soft=limits.tool_calls_soft, hard=limits.tool_calls_limit)] if paid_attempt is None else []
        approvals = refuse_approvals_capability(refused)
        guard = tool_guard_capability(timeouts=tool_timeouts(tools), default_timeout_s=limits.tool_timeout_s)
        if trace is not None and trace.level > 0:
            declared = {**(WEB_TRACE if reader is not None else {}), **(kb.trace_tools() if kb is not None else {}), **(kind.trace_tools or {})}
            if kb is not None and kb.session.precise_citations:
                declared.update(kb.trace_tools())  # private database reads never log query/path/content

            # bad_arguments first: on a validation error the trace (later in the list) records it before this one recovers.
            caps[:0] = [bad_arguments_capability(), lenient_json_args_capability(), TraceCapability(trace, declared, tool_categories(tools)), *budget, approvals, guard]
        else:
            caps[:0] = [bad_arguments_capability(), lenient_json_args_capability(), *budget, approvals, guard]
        changing = changing_tools(tools, _tool_name, tool_categories(tools))
        if paid_attempt is None and changing:
            actions = FailedActions(changing)
            caps.append(actions)
        if limits.detect_loops and paid_attempt is None:  # a paid run has its own bounds and admits no message of ours
            caps.extend(loop_capabilities(trace.loop_found if trace is not None and trace.level > 0 else None))
        caps.append(usage_tally_capability(out.usage))
        if closing := closing_tool_names(tools, _tool_name):
            caps.append(closing_tools_capability(closing))
        caps.extend(own_capabilities)
        if reader is not None:
            caps.append(WebAlone(reader, map(_tool_name, tools)))  # the last: it sees what the model is really offered
        extra["capabilities"] = caps
        # A silent model is asked once more (`capabilities.silence`), also with `retries=0`; a paid run keeps the budget it was reviewed with.
        extra["retries"] = {"tools": kind.retries, "output": kind.retries if paid_attempt else max(kind.retries, 1)}
        model_settings = dict(limits.model_settings or {})
        if paid_attempt is not None and kind.data_rules:  # the paid model takes its settings from the run; it lets the data rules through, nothing else
            asked = (model_settings.get("extra_body") or {}).get("provider") or {}
            model_settings["extra_body"] = {"provider": {**asked, **kind.data_rules}}
        agent = Agent(
            model,
            deps_type=type(deps),
            instructions=instructions,
            tools=tools,
            model_settings={
                **model_settings,
                "max_tokens": min(limits.max_tokens, paid_attempt.config.max_output_tokens) if paid_attempt else limits.max_tokens,
            },
            **extra,
        )
    except Exception:  # noqa: BLE001 - the stream ends with one `error` frame; the cause goes to the log
        log.exception("chat: could not build the %s agent", kind.name)
        yield ErrorEvent(error=DEFAULT_ERROR_MESSAGES["failed"], code="failed")
        return
    after_tool = None
    if kind.after_tool is not None:
        hook = kind.after_tool
        after_tool = lambda name, result: hook(deps, name, result)  # noqa: E731
    source = stream_agent_run(
        agent=agent,
        deps=deps,
        user_message=prompt,
        message_history=convert_history(history),
        deferred_tool_results=None,
        is_admin_chat=False,
        out=out,
        log_prefix=f"chat:{kind.name}",
        wire="widget",
        limits=RunLimits(
            request_limit=min(limits.request_limit, paid_attempt.config.max_requests) if paid_attempt else limits.request_limit,
            tool_calls_limit=limits.tool_calls_limit if paid_attempt is not None else None,
        ),
        payload_kinds=kind.payload_kinds,
        phase_for_tool=kind.phase_for_tool,
        emit_reasoning=kind.stream_reasoning,
        require_answer=True,
        tool_output_chars=limits.tool_output_chars,
        pricer=pricer,
        price_timeout_s=price_timeout_s,
        after_tool=after_tool,
        changing=changing,
        language=(page or {}).get("lang") or "",
    )
    said: list[str] = []
    told = False
    async with aclosing(source):
        async for event in source:
            if not told and (tainted or (reader is not None and reader.read_a_page)):
                told = out.read_a_page = True  # before the next words, which may repeat the page
                yield UntrustedContentEvent()
            if isinstance(event, TextDeltaEvent):
                said.append(event.delta)
            elif isinstance(event, DoneEvent):
                if kb is not None and (note := await sync_to_async(kb.note_for)("".join(said))):
                    log.warning("chat:%s: answer cites a knowledge file it did not open", kind.name)
                    said.append(note)
                    yield TextDeltaEvent(delta=note)
                if actions is not None and (notice := actions.notice()) is not None:
                    log.warning("chat:%s: not done: %s", kind.name, ", ".join(f"{name} ({outcome})" for name, outcome in actions.open.items()))
                    yield UIPayloadEvent(kind=NOT_DONE, data=notice)
                if kind.closing_payloads is not None:
                    for closing in _closing(kind, deps, "".join(said)):
                        yield closing
            yield event


async def _web_reader(kind: ChatKind, turn: "WebTurn", tools: Sequence[Any], history: list[dict], *, links: bool, **facts: Any) -> "tuple[WebSession | None, str]":
    """The session of the web tools and what stands in front of the message: the pages opened earlier, and to open the page that it names; None where this answer may not open any, with the reason in the log.
    Nothing to open, neither an address of the person's nor a page from before: no tools either, so such an answer pays for none."""
    from django_cfg.modules.django_llm.agent.web.policy import why_not

    why = why_not(turn, tools, _tool_name, **facts)
    addresses = {} if why else written(turn.words)
    earlier = ""
    session = None
    if not why:
        session = WebSession(
            PersonsWords(addresses), Shelf(turn.thread), person=str(turn.user), result_chars=kind.limits.tool_result_chars, taken=ids_in(history), links=links,
        )
        earlier = await session.earlier()
        if any(not one.among for one in written(turn.words[-1:]).values()):  # this very message
            earlier = f"{earlier}\n{OPEN_FIRST}".strip()
        why = "" if addresses or earlier else "the person has named no address"
    log.info("chat:%s: web pages %s", kind.name, f"cannot be opened: {why}" if why else "can be opened" if links else "can be opened, their links not followed: the thread holds something like a code")
    return (None, "") if why else (session, earlier)


def _turn_note(kind: ChatKind, deps: Any) -> str | None:
    if kind.turn_note is None:
        return None
    try:
        return kind.turn_note(deps)
    except Exception:  # noqa: BLE001 - the page's own title is there instead
        log.exception("chat:%s: turn_note failed", kind.name)
        return None


def _closing(kind: ChatKind, deps: Any, text: str) -> list[UIPayloadEvent]:
    """The kind's `closing_payloads` for the finished text, held to `payload_kinds`. A failing hook costs the extras, never the answer."""
    try:
        pairs = coerce_payloads(kind.closing_payloads(deps, text))
    except Exception:  # noqa: BLE001
        log.exception("chat:%s: closing_payloads failed", kind.name)
        return []
    out: list[UIPayloadEvent] = []
    for payload_kind, data in pairs:
        if payload_kind not in kind.payload_kinds:
            log.warning("chat:%s: closing payload of undeclared kind %r dropped", kind.name, payload_kind)
            continue
        out.append(UIPayloadEvent(kind=payload_kind, data=data))
    return out


def replay_events(answer: StoredMessage) -> list[SSEEvent]:
    """The events that replay a stored `done` answer: its text and its payloads as they came, then `done` with `replayed`."""
    out: list[SSEEvent] = [
        TextDeltaEvent(delta=piece) if isinstance(piece, str) else UIPayloadEvent(kind=piece["kind"], data=piece["data"])
        for piece in in_order(answer.text, answer.parts)
    ]
    out.append(
        DoneEvent(
            tokens_input=answer.tokens_in,
            tokens_output=answer.tokens_out,
            cost_usd=float(answer.cost_usd or 0),
            finish_reason="stop",
            replayed=True,
        )
    )
    return out
