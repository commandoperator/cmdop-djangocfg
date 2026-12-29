"""The AI account is out of money: the admins get a letter at once, one more each day it lasts, and one when it works again.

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

#: One letter at the first refusal and one more a day later, if it still refuses. Several projects share an account, so an hour was too often.
CREDIT_EVERY = 24 * 60 * 60
#: "Works again" waits for an hour without a refusal: near zero a short question passes and a long one does not. It also keeps two letters
#: about an empty account an hour apart.
QUIET = 60 * 60
#: How often one process looks whether a model that answers is the one that was refused.
LOOK_EVERY = 5 * 60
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
        "\n\nWhile this lasts, you get this letter once a day, and a short one when it works again.",
        note=model or "?",
    )


def budget_spent(name: str, limit_usd: object = None) -> None:
    """Our own limit for the day refused."""
    _tell(
        f"budget:{name}:{time.strftime('%Y-%m-%d', time.gmtime())}", BUDGET_EVERY, "The AI budget of the day is spent",
        f"The project's own daily limit is reached: {name}" + (f", {limit_usd} USD" if limit_usd is not None else "") + ".\n"
        "\nWhat falls under it is refused until 00:00 UTC. To go on today, raise it: DjangoConfig.llm.daily_budget_usd.",
    )


def rate_not_approved(kind: str, why: str) -> None:
    """The model or the price of a chat is no longer what its budget was approved for, so the chat is paused."""
    _tell(f"rate:{kind}", BUDGET_EVERY, f"The chat {kind!r} is paused: its model or price is not approved", why, log=f"chat {kind!r} is paused. {why}")


def works(model: str) -> None:
    """``model`` has answered. When it is the one whose refusal the admins were told of, they hear that it works again."""
    now = time.monotonic()
    if not model or _seen.get("works:" + model, 0) > now:
        return
    _seen["works:" + model] = now + LOOK_EVERY
    run_detached(_recovered, model, name="llm-money-letter")


def _recovered(model: str) -> None:
    from django.core.cache import cache

    mark = _PREFIX + "credit"
    try:
        if cache.get(mark) != model or cache.get(mark + ":refused"):
            return
        # Once a day: an account that is topped up by small sums does not write all night. The mark stays then, and so does the silence.
        if cache.add(mark + ":again", 1, CREDIT_EVERY) and cache.delete(mark):
            _send("The AI account works again", f"The AI provider answers again.\nModel: {model}\n\nNothing has to be done.")
    except Exception:  # noqa: BLE001
        logger.warning("Whether the AI account works again could not be looked at", exc_info=True)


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


def _tell(key: str, every: int, subject: str, message: str, note: str = "1", log: str = "") -> None:
    now = time.monotonic()
    if _seen.get(key, 0) > now:
        return
    _seen[key] = now + RETRY_AFTER
    logger.warning("%s", log or subject)  # not an error of the code: the monitor would write a second letter about it
    run_detached(_deliver, key, every, subject, message, note, name="llm-money-letter")  # in place inside an RQ job


def _deliver(key: str, every: int, subject: str, message: str, note: str) -> None:
    from django.core.cache import cache

    mark = _PREFIX + key
    try:
        try:
            cache.set(mark + ":refused", 1, QUIET)
            mine = cache.add(mark, note, every)  # one of all processes writes the letter
            shared = True
        except Exception:  # noqa: BLE001 - no cache: each process counts for itself
            mine, shared = True, False
        if not mine:
            return
        told = _send(subject, message)
        if not shared and told:
            _seen[key] = time.monotonic() + every
        elif shared and not told:
            cache.set(mark, note, RETRY_AFTER)
    except Exception:  # noqa: BLE001
        logger.warning("The letter could not be sent: %s", subject, exc_info=True)


def _send(subject: str, message: str) -> bool:
    from django_cfg.modules.django_llm import _integration

    config = _integration.get_current_config()
    project = getattr(config, "project_name", "") or "Django"
    site = getattr(config, "site_url", "") or ""
    told = _integration.send_admin_notification(
        subject=f"[{project}] {subject}", message=message + (f"\n\n{site}" if site else ""), wait=True,
    )
    return any(told.values())


__all__ = ["account_empty", "budget_spent", "look_at", "rate_not_approved", "works"]
