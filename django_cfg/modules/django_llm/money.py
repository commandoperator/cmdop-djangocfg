"""The AI account is out of money: the admins get a letter at once, not more than one an hour.

Called where a provider refuses for want of credit (chat, `LLMClient`, embeddings, pictures, video, speech) and where our own daily budget is
spent. It never raises and never makes the caller wait for the mail server. The letter names the model and the reason, never the provider's
answer, which can hold the prompt.

Who gets it: ``DjangoConfig.admin_emails``, and Telegram when it is configured.
"""

from __future__ import annotations

import logging
import time

from django_cfg.core.utils.background import run_detached

logger = logging.getLogger("django_cfg.modules.django_llm.monitoring")

#: One letter an hour while the account stays empty.
CREDIT_EVERY = 60 * 60
#: Our own budget comes back at 00:00 UTC, so one letter for each day of it.
BUDGET_EVERY = 24 * 60 * 60
#: Nobody could be told (no mail server, no address): try again, but not at every question.
RETRY_AFTER = 5 * 60

_PREFIX = "django_cfg:llm:money:"
_seen: dict[str, float] = {}  # this process alone: spares a thread per refused call, and holds when the cache is down


def account_empty(model: str = "") -> None:
    """The provider refused: no credit."""
    _tell(
        "credit", CREDIT_EVERY, "The AI account is out of money",
        "The AI provider refuses requests: the account has no credit left.\n"
        + (f"Model: {model}\n" if model else "")
        + "\nUntil it is topped up, the assistant says that it is unavailable, and whatever else asks an AI model fails."
        "\nIt works again by itself after the payment; nothing has to be restarted."
        "\n\nOpenRouter: https://openrouter.ai/settings/credits\nOpenAI: https://platform.openai.com/settings/organization/billing"
        "\n\nWhile this lasts, you get this letter once an hour at most.",
    )


def budget_spent(name: str, limit_usd: object = None) -> None:
    """Our own limit for the day refused."""
    _tell(
        f"budget:{name}:{time.strftime('%Y-%m-%d', time.gmtime())}", BUDGET_EVERY, "The AI budget of the day is spent",
        f"The project's own daily limit is reached: {name}" + (f", {limit_usd} USD" if limit_usd is not None else "") + ".\n"
        "\nWhat falls under it is refused until 00:00 UTC. To go on today, raise it: DjangoConfig.llm.daily_budget_usd.",
    )


def look_at(exc: BaseException) -> None:
    """Tell of it when ``exc`` (or a member of a failed chain) is a refusal for want of credit. Anything else: nothing."""
    try:
        from django_cfg.modules.django_llm.agent.runtime.errors import PROVIDER_CREDIT, classify
        from django_cfg.modules.django_llm.core.errors import LLMCreditsError

        if isinstance(exc, LLMCreditsError):
            account_empty(exc.model or "")
            return
        info = classify(exc)
        if info.code == PROVIDER_CREDIT:
            account_empty(info.model)
    except Exception:  # noqa: BLE001 - a letter must not turn a refusal into a crash
        logger.warning("The refusal for want of credit could not be looked at", exc_info=True)


def _tell(key: str, every: int, subject: str, message: str) -> None:
    now = time.monotonic()
    if _seen.get(key, 0) > now:
        return
    _seen[key] = now + RETRY_AFTER
    logger.warning("%s", subject)  # not an error of the code: the monitor would write a second letter about it
    run_detached(_deliver, key, every, subject, message, name="llm-money-letter")  # in place inside an RQ job


def _deliver(key: str, every: int, subject: str, message: str) -> None:
    from django.core.cache import cache

    from django_cfg.modules.django_llm import _integration

    mark = _PREFIX + key
    try:
        try:
            mine = cache.add(mark, 1, every)  # one of all processes writes the letter
            shared = True
        except Exception:  # noqa: BLE001 - no cache: each process counts for itself
            mine, shared = True, False
        if not mine:
            return
        config = _integration.get_current_config()
        project = getattr(config, "project_name", "") or "Django"
        site = getattr(config, "site_url", "") or ""
        told = _integration.send_admin_notification(
            subject=f"[{project}] {subject}", message=message + (f"\n\n{site}" if site else ""), wait=True,
        )
        if any(told.values()):
            _seen[key] = time.monotonic() + every
        elif shared:
            cache.set(mark, 1, RETRY_AFTER)
    except Exception:  # noqa: BLE001
        logger.warning("The letter could not be sent: %s", subject, exc_info=True)


__all__ = ["account_empty", "budget_spent", "look_at"]
