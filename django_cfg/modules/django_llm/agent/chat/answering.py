"""Can the chat answer just now? Said when somebody opens it, so nobody writes a question into a chat that cannot answer.

Two sources. What the server knows by itself (the kill switch, a paused purpose, a spent budget) is asked each time. What only the provider
knows (no credit, a refused key, a retired model) is learned from a run that failed for good, and remembered here.

The memory is a note that goes by itself, never a switch: it lives ten minutes, the first answer that works takes it away, and it closes
nothing. A question asked meanwhile runs as always. So a chat cannot stay "unavailable" after the account is topped up, whatever is lost on
the way: at worst the line stands for ten minutes too long. Without a cache there is no note, and the chat reads as working.
"""

from __future__ import annotations

import logging

logger = logging.getLogger("django_cfg.modules.django_llm.chat")

NOTE_TTL = 10 * 60


def _key(kind: str, visitor: bool) -> str:
    return f"django_cfg:chat:cannot_answer:{kind}:{'visitor' if visitor else 'user'}"


def cannot(kind: str, visitor: bool) -> bool:
    """Did the last run of this kind fail in a way that asking again does not mend?"""
    from django.core.cache import cache

    try:
        return cache.get(_key(kind, visitor)) is not None
    except Exception:  # noqa: BLE001
        return False


def learn(kind: str, visitor: bool, *, works: bool) -> None:
    from django.core.cache import cache

    try:
        if works:
            cache.delete(_key(kind, visitor))
        else:
            cache.set(_key(kind, visitor), 1, NOTE_TTL)
    except Exception:  # noqa: BLE001
        logger.warning("chat: whether %s can answer could not be noted", kind, exc_info=True)


__all__ = ["NOTE_TTL", "cannot", "learn"]
