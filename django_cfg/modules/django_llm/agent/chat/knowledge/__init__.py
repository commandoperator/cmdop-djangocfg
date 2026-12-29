"""A knowledge base for a chat kind: a folder of markdown the model searches, outlines and reads, with citations.

    ChatKind(..., knowledge=True)                       # the folder in CHAT__KNOWLEDGE_DIR (default <BASE_DIR>/knowledge)
    ChatKind(..., knowledge="public")                   # one subfolder of it
    ChatKind(..., knowledge=lambda deps: "staff" if deps.is_staff else "public")   # per request, from what make_deps built
    ChatKind(..., knowledge=Knowledge(base=my_base, language="German"))

Default off. A missing or empty folder is also off (nothing is added to the prompt, no tool is offered). The files stay the source
of truth; the index is rebuilt in the worker when they change. See `../@docs/chat-knowledge.md`.
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from django_cfg.modules.django_llm.agent.chat.knowledge.base import (
    DiskKnowledgeBase,
    Entry,
    KbError,
    KbNotFound,
    KbPathError,
    KnowledgeBase,
    Page,
    ScopedKnowledgeBase,
    StubKnowledgeBase,
)
from django_cfg.modules.django_llm.agent.chat.knowledge.index import Hit
from django_cfg.modules.django_llm.agent.chat.knowledge.check import Report, check, check_dir
from django_cfg.modules.django_llm.agent.chat.knowledge.settings import disk_base, knowledge_dir, knowledge_language, warn_missing, warn_once
from django_cfg.modules.django_llm.agent.chat.knowledge.tools import Caps, KbSession, ReadSpan, guard_note, make_tools, prompt_block
from django_cfg.modules.django_llm.agent.chat.knowledge.tree import render_tree

log = logging.getLogger(__name__)

__all__ = [
    "Caps", "DiskKnowledgeBase", "Report", "check", "check_dir", "Entry", "Hit", "KbError", "KbNotFound", "KbPathError", "KbSession", "Knowledge", "KnowledgeBase",
    "KnowledgeRuntime", "Page", "ReadSpan", "ScopedKnowledgeBase", "StubKnowledgeBase", "render_tree", "resolve", "runtime",
]


@dataclass(frozen=True)
class Knowledge:
    """The explicit form of `ChatKind.knowledge`. `source`: `True` (the configured folder), a subfolder name, an absolute `Path`
    (its own folder) or any `KnowledgeBase`."""

    source: Any = True
    language: str | None = None  # the language the files are written in; default CHAT__KNOWLEDGE_LANGUAGE, else English
    caps: Caps = field(default_factory=Caps)
    guard: bool = True  # append a note when the answer cites a file this answer never opened
    tool_prefix: str = "kb_"  # tool names are `<prefix>tree|search|outline|read`; set it when a host tool already uses `kb_search` ...
    precise_citations: bool = False  # database revisions require exact read spans, not just a path
    public: bool = False  # these texts may be known to anybody. Only then may a kind with `web=True` open web pages beside them: a page can draw out what the agent has read
    original_query: str | None = None  # an already-prepared current question, never an embedding callback


Spec = Any  # None | bool | str | Path | KnowledgeBase | Knowledge | Callable[[deps], Spec]


@dataclass
class KnowledgeRuntime:
    session: KbSession
    prompt: str
    tools: list[Callable[..., Any]]
    guard: bool
    prefix: str = "kb_"
    public: bool = False

    def tool_names(self) -> list[str]:
        return [t.name for t in self.tools]

    def trace_tools(self) -> dict[str, Any]:
        """The trace declarations of the four tools: retriever steps whose paths and search text may be shown at level 2, never the text read."""
        from django_cfg.modules.django_llm.agent.trace import StepPlace, StepRef, ToolRole, ToolTrace

        search, document = StepPlace(kind="search"), StepPlace(kind="document")

        def named(args: dict, _result: str | None) -> StepPlace:
            title = self.session.title_of(args.get("path"))  # only of a file that exists: the path is the model's word
            return StepPlace(kind="document", name=title) if title else document

        def opened(args: dict, _result: str | None) -> list[StepRef]:
            path = args.get("path")
            return [StepRef(kind="document", id=str(path))] if isinstance(path, str) and path else []

        p = self.prefix
        shared = {"role": ToolRole.RETRIEVER}
        if self.session.precise_citations:
            # Private revision scopes can change. Retain safe labels and
            # outcomes only; never persist query or scoped document refs
            # as trace details. Existing file-KB trace contract unchanged.
            return {
                f"{p}tree": ToolTrace("Browsing the library", place=search, **shared),
                f"{p}search": ToolTrace("Searching the library", place=search, **shared),
                f"{p}outline": ToolTrace("Reading an outline", place=document, **shared),
                f"{p}read": ToolTrace("Reading a document", place=document, **shared),
            }
        return {
            f"{p}tree": ToolTrace("Browsing the library", args=("path", "depth"), place=search, **shared),
            f"{p}search": ToolTrace("Searching the library", args=("query", "path_prefix"), query_arg="query", place=search, **shared),
            f"{p}outline": ToolTrace("Reading an outline", args=("path",), refs=opened, place=named, **shared),
            f"{p}read": ToolTrace("Reading a document", args=("path", "section"), refs=opened, place=named, **shared),
        }

    def note_for(self, answer: str) -> str:
        if not self.guard:
            return ""
        missing = self.session.unopened(answer)
        return guard_note(missing) if missing else ""


def _base_for(source: Any) -> KnowledgeBase | None:
    if source is None or source is False:
        return None
    if isinstance(source, KnowledgeBase):
        return source
    if source is True:
        root = knowledge_dir()
        if not root:
            warn_missing()
            return None
        return disk_base(root)
    if isinstance(source, Path) or (isinstance(source, str) and Path(source).is_absolute()):
        if Path(source).is_dir():
            return disk_base(source)
        warn_once(f"chat knowledge: folder {source} does not exist; the kind answers without a knowledge base (is it copied into the image?)")
        return None
    if isinstance(source, str):
        root = knowledge_dir()
        if not root:
            warn_missing()
            return None
        return ScopedKnowledgeBase(disk_base(root), source)
    raise TypeError(f"ChatKind.knowledge: unsupported source {source!r}")


def resolve(spec: Spec, deps: Any) -> tuple[KnowledgeBase, Knowledge] | None:
    """The base and settings a kind uses for this request, or `None` (off). A callable gets the kind's deps."""
    if callable(spec) and not isinstance(spec, KnowledgeBase | Knowledge):
        spec = spec(deps)
    knowledge = spec if isinstance(spec, Knowledge) else Knowledge(source=spec)
    source = knowledge.source
    if callable(source) and not isinstance(source, KnowledgeBase):
        source = source(deps)
    base = _base_for(source)
    return (base, knowledge) if base is not None else None


def runtime(spec: Spec, deps: Any, *, question: str | None = None, tool_result_chars: int | None = None) -> KnowledgeRuntime | None:
    """Everything one answer needs: the prompt block, the tools bound to a fresh budget, the guard. `None` when off or empty.
    A knowledge base that fails here is logged and the chat goes on without it."""
    try:
        found = resolve(spec, deps)
        if found is None:
            return None
        if not found[0].entries():
            warn_once(f"chat knowledge: the knowledge base is empty ({found[0].__class__.__name__}); the kind answers without it")
            return None
        base, knowledge = found
        prefix = knowledge.tool_prefix
        language = knowledge.language or knowledge_language()
        original = knowledge.original_query if knowledge.original_query == question else None
        # The optional app is imported only when installed. Its exact
        # database implementation can prepare one admitted question here;
        # arbitrary protocol backends and tool callbacks cannot dispatch.
        from django.apps import apps

        if apps.ready and apps.is_installed("django_cfg.apps.tools.knowledge"):
            from django_cfg.apps.tools.knowledge.backend import DatabaseKnowledgeBase

            if type(base) is DatabaseKnowledgeBase:
                base = base.for_question(question)
                original = base.prepared_question
        session = KbSession(
            base, knowledge.caps, language=language, prefix=prefix,
            precise_citations=knowledge.precise_citations, original_query=original,
            result_chars=tool_result_chars,
        )
        return KnowledgeRuntime(
            session,
            prompt_block(base, language, knowledge.caps, prefix, precise=knowledge.precise_citations, semantic=original is not None),
            make_tools(session), knowledge.guard, prefix, knowledge.public,
        )
    except Exception:  # noqa: BLE001 - a broken knowledge base must not stop the chat
        log.exception("chat: knowledge base unavailable, answering without it")
        return None
