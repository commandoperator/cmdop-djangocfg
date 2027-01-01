"""The default kind: instructions, model chain and (optionally) a knowledge folder, all from `ChatConfig`. No tools: a
project that needs tools registers its own kind with `django_llm.agent.chat.kind.register` and names it in a request."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from django_cfg.apps.tools.chat.settings import chat_config
from django_cfg.models.django.chat import ChatConfig
from django_cfg.models.django.knowledge import KnowledgeBindingConfig
from django_cfg.modules.django_llm.agent.chat import kind as kinds


@dataclass
class Deps:
    user_id: int | None  # None for an anonymous visitor
    thread_id: uuid.UUID
    instructions: str
    user: Any = None


def _web(cfg: ChatConfig) -> bool | None:
    """What the project said; else the default of the ready chat, which never reaches one with a knowledge base."""
    from django_cfg.modules.django_llm.agent.web import policy

    if cfg.web is None and policy.ON_BY_DEFAULT and _knowledge(cfg) is None and cfg.spend is None:
        return True
    return cfg.web


def _knowledge(cfg: ChatConfig):
    from django.conf import settings

    from django_cfg.modules.django_llm.agent.chat.knowledge import Knowledge

    if isinstance(cfg.knowledge, KnowledgeBindingConfig):
        from django_cfg.apps.tools.knowledge.service import database_knowledge

        return database_knowledge(cfg.knowledge, language=cfg.knowledge_language)

    public = cfg.audience == "public" and cfg.default_kind in cfg.public_kinds  # any visitor may read it out already
    if cfg.knowledge_dir:
        path = Path(cfg.knowledge_dir)
        if not path.is_absolute():
            path = Path(str(getattr(settings, "BASE_DIR", "."))) / path
        return Knowledge(source=path, language=cfg.knowledge_language, public=public)
    if cfg.knowledge:
        return Knowledge(source=cfg.knowledge, language=cfg.knowledge_language, public=public)
    return None


def build_default_kind(cfg: ChatConfig) -> kinds.ChatKind:
    tools: list = []
    payload_kinds: frozenset[str] = frozenset()
    desk = None
    handoff = cfg.handoff if cfg.handoff is not None and cfg.handoff.offer else None
    if handoff is not None:  # opt-in: the tool and its card kind exist only when the project switched lead capture on
        from django_cfg.modules.django_llm.agent.chat.handoff import PART_KIND, Consent, request_human_tool

        tools = [request_human_tool(Consent(handoff.consent_text, handoff.consent_version), fields=handoff.fields)]
        payload_kinds = frozenset({PART_KIND})
    if cfg.request_desk is not None or (handoff is not None and handoff.from_account):
        from django_cfg.apps.tools.chat.handoff import get_request_desk
        from django_cfg.modules.django_llm.agent.chat.request import REQUEST_KIND, offer_request_tool

        payload_kinds |= {REQUEST_KIND}
        desk = get_request_desk()
    return kinds.ChatKind(
        name=cfg.default_kind,
        prompt_version="cfg-chat-1",
        models=() if cfg.task else tuple(cfg.models),
        task=cfg.task,
        build_instructions=lambda deps: deps.instructions,
        # one way to a person at a time: the card for who has an account, the form for a visitor
        build_tools=lambda deps: [offer_request_tool(desk, deps.user)] if desk is not None and deps.user is not None else list(tools),
        payload_kinds=payload_kinds,
        make_deps=lambda scope: Deps(scope.user.pk if scope.user is not None else None, scope.thread_id, cfg.instructions, scope.user),
        limits=kinds.KindLimits(
            max_tokens=cfg.max_tokens,
            replay_tool_calls_of=0 if isinstance(cfg.knowledge, KnowledgeBindingConfig) else kinds.KindLimits().replay_tool_calls_of,
        ),
        history_window=cfg.history_window,
        history_chars=cfg.history_chars,
        about_user=cfg.about_user if isinstance(cfg.about_user, bool) else tuple(cfg.about_user),
        right_now=cfg.right_now if isinstance(cfg.right_now, bool) else tuple(cfg.right_now),
        learn_user=cfg.learn_user,
        answer_language=cfg.answer_language,
        knowledge=_knowledge(cfg),
        steps=cfg.steps,
        web=_web(cfg),
        attachments=cfg.attachments.policy() if cfg.attachments is not None else None,
    )


def register_default_kind() -> kinds.ChatKind | None:
    """Register the configured default kind once; a kind of that name registered by the project wins."""
    cfg = chat_config()
    if not cfg.enabled:
        return None
    try:
        return kinds.get(cfg.default_kind)
    except kinds.UnknownKind:
        return kinds.register(build_default_kind(cfg))
