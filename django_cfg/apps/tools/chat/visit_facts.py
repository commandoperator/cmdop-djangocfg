"""What a person did in the chat, for the lead they send afterwards (``django_leads.visit_of``). Facts, made here and never by the browser.

The conversations are those of the request's own account or visitor token, so nobody hangs a stranger's on their lead. Only kinds that a
visitor may use count: a conversation of the staff with an assistant of theirs is nobody's visit.
"""

from __future__ import annotations

import secrets
from datetime import datetime, timedelta
from typing import Any

from django.db.models import Count, Max, Min, Q

from django_cfg.modules.django_leads.visit import CHATS, DONE, QUESTIONS, Chat
from django_cfg.modules.django_llm.agent.chat import handoff
from django_cfg.modules.django_llm.agent.chat import kind as kinds
from django_cfg.modules.django_llm.agent.chat.actor import ChatActor
from django_cfg.modules.django_llm.agent.chat.turn import Role
from django_cfg.modules.django_llm.agent.trace.step import StepKind, StepStatus

from .settings import chat_config

OLDEST = timedelta(days=90)
#: So many of a conversation's newest messages are read for the questions and for what was done.
_MESSAGES = 60


def chats_of(request: Any, now: datetime) -> tuple[Chat, ...]:
    """The conversations of whoever sends this request, oldest first."""
    actor = _actor(request)
    return conversations(actor, now, site=_site(request)) if actor is not None else ()


def _actor(request: Any) -> ChatActor | None:
    """The account, else the visitor of the token: in its header, or in the cookie where the form lies under the chat's own path.

    The cookie alone is enough here, unlike for a message: the facts go to the site's own team and never back to who asked.
    """
    from django_cfg.modules.django_llm.agent.chat.visitors import VisitorTokens, cookie_token_of, token_of

    user, config = getattr(request, "user", None), chat_config()
    if user is not None and getattr(user, "is_authenticated", False):
        return None if user.is_staff else ChatActor.of(user)
    if config.audience != "public":
        return None
    tokens = VisitorTokens(max_age_s=config.visitor_token_days * 86400)
    key = tokens.verify(token_of(request)) or tokens.verify(cookie_token_of(request))
    return ChatActor(visitor=key) if key else None


def _site(request: Any) -> str | None:
    """The site of the form, where threads belong to one; None: they are shown on every site."""
    from django_cfg.core.site import site_key

    return (site_key(request) or "") if chat_config().scope_threads_by_site else None


def _open_kinds() -> list[str]:
    config = chat_config()
    return config.public_kinds if config.audience == "public" else [config.default_kind]


def conversations(actor: ChatActor, now: datetime, *, site: str | None = None) -> tuple[Chat, ...]:
    from .models import Handoff, Message, Thread

    whose = {"owner": actor.user} if actor.is_user else {"visitor": actor.visitor} if actor.is_visitor else None
    if whose is None:
        return ()
    if site is not None:
        whose["site__in"] = {site, ""}  # as in the chat itself: those from before the sites were told apart name none
    of_the_person = Q(messages__role=Role.USER)
    threads = list(
        Thread.objects.filter(**whose, kind__in=_open_kinds(), updated_at__gte=now - OLDEST)
        .annotate(asked=Count("messages", filter=of_the_person), began=Min("messages__created_at", filter=of_the_person), ended=Max("messages__created_at", filter=of_the_person))
        .filter(asked__gt=0).order_by("-ended")[:CHATS]
    )
    if not threads:
        return ()
    states: dict[Any, set[str]] = {}
    for thread_id, state in Handoff.objects.filter(thread__in=threads).values_list("thread_id", "state"):
        states.setdefault(thread_id, set()).add(state)
    found = []
    for thread in threads:
        messages = list(Message.objects.filter(thread=thread).order_by("-seq").only("role", "text", "parts", "trace", "seq")[:_MESSAGES])
        found.append(Chat(
            id=_public_id(thread), started_at=thread.began, last_at=thread.ended, title=_no_contact(thread.title), messages=min(thread.asked, 9999),
            questions=tuple(reversed([_no_contact(one.text) for one in messages if one.role == Role.USER and one.text.strip()][:QUESTIONS])),
            done=_done(thread.kind, messages), human=_human(messages, states.get(thread.pk, set())),
            unanswered=not any(one.role == Role.ASSISTANT and (one.text.strip() or one.parts) for one in messages[:_after_the_last_question(messages)]),
        ))
    return tuple(reversed(found))


def _no_contact(text: str) -> str:
    """What somebody typed into the chat they did not leave for a call: an address or number goes only through the card, with its consent."""
    from django_cfg.modules.django_llm.agent.chat.handoff import strip_contact

    return strip_contact((text or "")[:1000], {}, limit=1000)  # far more than is sent, so no half number is left at the end


def _after_the_last_question(newest_first: list) -> int:
    """How many messages stand after the person's last one."""
    return next((at for at, one in enumerate(newest_first) if one.role == Role.USER), len(newest_first))


def _human(messages: list, states: set[str]) -> str:
    if "closed" in states:
        return "answered"
    shown = any(part.get("kind") == handoff.PART_KIND for one in messages for part in one.parts or () if isinstance(part, dict))
    return "asked" if states or shown else "none"  # a card that was not filled in is a wish too


def _done(kind: str, messages: list) -> tuple[str, ...]:
    """What the steps of the answers said to the person, each once, the newest last. A label counts only where the kind declares it: the
    readable name of any other tool is its inner name."""
    try:
        declared = {name: tool.label for name, tool in (kinds.get(kind).trace_tools or {}).items() if tool.label}
    except Exception:  # noqa: BLE001 - a kind that is gone tells nothing
        return ()
    said: dict[str, None] = {}
    for message in messages:
        steps = message.trace.get("steps") if isinstance(message.trace, dict) else None
        for step in reversed(steps if isinstance(steps, list) else []):
            if step.get("kind") == StepKind.TOOL and step.get("status") == StepStatus.OK and step.get("label") and step["label"] == declared.get(step.get("name")):
                said.setdefault(f"{step['label']}: {step['summary']}" if step.get("summary") else step["label"])
    return tuple(reversed(list(said)[:DONE]))


def _public_id(thread: Any) -> str:
    if not thread.public_id:
        type(thread).objects.filter(pk=thread.pk, public_id="").update(public_id=secrets.token_hex(12))
        thread.refresh_from_db(fields=["public_id"])  # another request may have been first
    return thread.public_id


__all__ = ["chats_of", "conversations"]
