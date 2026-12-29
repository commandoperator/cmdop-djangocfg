"""django_cfg.W083 to W086: chats that say `web=True` and cannot open a page, or not on every worker.

Only what is fixed at the start is here. Whether an answer opens pages is decided for each answer; the reason is in the log (`agent.web.policy`).
"""

from __future__ import annotations

import sys

from django.conf import settings
from django.core.checks import Warning, register

_KINDS = "django_cfg.modules.django_llm.agent.chat.kind"


@register("django_cfg")
def check_chats_that_open_pages(app_configs=None, **kwargs):
    kinds = sys.modules.get(_KINDS)  # nobody has registered a chat when it is not loaded
    reading = [kind for name in kinds.names() if (kind := kinds.get(name)).web] if kinds is not None else []
    if not reading:
        return []
    names = ", ".join(kind.name for kind in reading)
    return [*_cache(names), *_way_out(names), *_own_addresses(names), *(found for kind in reading for found in _knowledge(kind))]


def _cache(names: str) -> list[Warning]:
    backend = settings.CACHES.get("default", {}).get("BACKEND", "").rsplit(".", 1)[-1]
    if backend == "DummyCache":
        said = "keeps nothing, so the pages of a day cannot be counted and none is opened"
    elif backend == "LocMemCache" and not settings.DEBUG:
        said = "belongs to one process: another worker does not know the pages that this one has opened, and each counts the day for itself"
    else:
        return []
    return [Warning(f"Chats with web=True ({names}): the cache {backend} {said}.", hint="Set redis_url, so that all workers share one cache.", id="django_cfg.W083")]


def _way_out(names: str) -> list[Warning]:
    from django_cfg.modules.django_llm.agent.web.fetch import can_go_out

    if can_go_out():
        return []
    return [Warning(
        f"Chats with web=True ({names}) open no page: all requests go through the egress proxy, and nobody has said that it refuses inner addresses.",
        hint="If it does, say so: EgressConfig(proxy_url=..., blocks_private=True).", id="django_cfg.W084")]


def _own_addresses(names: str) -> list[Warning]:
    from django_cfg.core.own_address import HOW_TO_SAY_IT, own_addresses_missing

    if not own_addresses_missing():
        return []
    return [Warning(
        f"Chats with web=True ({names}) open no page: nobody has said which public addresses this server has, and a stranger's name may lead to it.",
        hint=f"In your DjangoConfig: {HOW_TO_SAY_IT}. Or EDGE__OWN_ADDRESSES=<IPv4>,<IPv6 network>/64 in the environment.", id="django_cfg.W086")]


def _knowledge(kind) -> list[Warning]:
    from django_cfg.modules.django_llm.agent.chat.knowledge import Knowledge

    base = kind.knowledge
    if base in (None, False) or getattr(base, "public", False) or (callable(base) and not isinstance(base, Knowledge)):
        return []
    return [Warning(
        f"The chat {kind.name} has web=True and a knowledge base that nobody calls public, so it never opens a page.",
        hint="If anybody may read these texts: Knowledge(..., public=True).", id="django_cfg.W085")]
