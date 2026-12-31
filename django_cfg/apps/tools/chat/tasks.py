"""RQ tasks the schedules of `ChatConfig` run: thin wrappers over `chat_reap` / `chat_prune` (`agent.chat.ops`). Counts only."""

from __future__ import annotations

from typing import Any

from django_cfg.modules.django_llm.agent.chat import ops

MODEL = "cfg_chat.Thread"


def reap(older_than_s: float = ops.REAP_AFTER_S) -> int:
    """Close stuck answers and delete uploads nobody sent past their TTL. Returns the answers closed; counts only."""
    model = ops.thread_model(MODEL)
    ops.reap_attachments(model)
    return ops.reap(model, older_than_s=older_than_s)


def prune(days: int = ops.PRUNE_AFTER_DAYS, kind: str | None = None) -> dict[str, Any]:
    result = ops.prune(ops.thread_model(MODEL), days=days, kind=kind)
    return {"threads": result.threads, "messages": result.messages}


def prune_visitors(days: int = 14) -> dict[str, Any]:
    """Delete anonymous visitors' threads idle `days` (a claimed thread is a user's and follows `prune_days`). Counts only."""
    result = ops.prune(ops.thread_model(MODEL), days=days, only={"owner__isnull": True})
    return {"threads": result.threads, "messages": result.messages}


def prune_handoffs(days: int = 180) -> dict[str, Any]:
    """Delete requests for a person older than `days` (`ChatConfig.handoff.retention_days`). Counts only."""
    from datetime import timedelta

    from django.utils import timezone

    from django_cfg.apps.tools.chat.models import Handoff

    deleted, _ = Handoff.objects.filter(created_at__lt=timezone.now() - timedelta(days=days)).delete()
    return {"handoffs": deleted}


def hand_over_requests() -> dict[str, Any]:
    """Requests for a person that did not reach the CRM's queue at once (`ChatConfig.handoff.to_receiver`). Counts only."""
    from django_cfg.apps.tools.chat.handoff import hand_over_waiting

    return hand_over_waiting()


def watch_spend() -> dict[str, Any]:
    """Say in the log, once each, that the money of a chat with `spend` ends in thirty or seven days, or is 80 % spent. Counts only."""
    from django_cfg.apps.tools.chat.settings import chat_config
    from django_cfg.apps.tools.chat.spend_watch import ring

    return {"told": ring(chat_config())}


def vectorise(limit: int = 200) -> dict[str, Any]:
    """Embed the chunks of threads with new messages (one batched call). Does nothing while `ChatConfig.vectors` is off. Counts only."""
    from django_cfg.apps.tools.chat.vectors import sync

    return sync(limit=limit)
