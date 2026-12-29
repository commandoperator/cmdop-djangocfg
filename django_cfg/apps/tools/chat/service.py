"""`ChatService` over the app's tables, its policy read from `ChatConfig` on every use."""

from __future__ import annotations

from functools import lru_cache

from django.utils.module_loading import import_string

from django_cfg.apps.tools.chat.settings import chat_config
from django_cfg.modules.django_llm.agent.chat.admission import MonetaryPolicy
from django_cfg.modules.django_llm.agent.chat.limits import TokenBreaker
from django_cfg.modules.django_llm.agent.chat.actor import as_actor
from django_cfg.modules.django_llm.agent.chat.errors import QuotaExceeded, RateLimited, SignInRequired
from django_cfg.modules.django_llm.agent.chat.service import ChatPolicy, ChatService, day_start

breaker = TokenBreaker(budget=lambda: chat_config().daily_token_budget, key="cfg_chat:tokens:{day}")
#: Visitors' share of the day (`visitor_daily_token_budget`): spent, visitors are asked to sign in; users go on.
visitor_breaker = TokenBreaker(budget=lambda: chat_config().visitor_daily_token_budget, key="cfg_chat:visitor-tokens:{day}")


def on_answer(message, outcome) -> None:
    """Every answer counts toward the site's tokens; a visitor's answer toward the visitors' share too."""
    breaker.on_answer(message, outcome)
    thread = getattr(message, "thread", None)
    if getattr(thread, "visitor", ""):
        visitor_breaker.on_answer(message, outcome)
    elif getattr(thread, "owner_id", None) and chat_config().user_daily_token_budget:
        person_breaker(thread.owner_id).on_answer(message, outcome)


def person_breaker(user_id) -> TokenBreaker:
    """One person's tokens of the day (`user_daily_token_budget`)."""
    return TokenBreaker(budget=lambda: chat_config().user_daily_token_budget, key=f"cfg_chat:user-tokens:{user_id}:{{day}}")


def policy() -> ChatPolicy:
    cfg = chat_config()
    spend = visitor_spend = None
    if cfg.spend is not None:
        from django_cfg.apps.tools.chat.spend import DjangoSpendLedger

        spend = MonetaryPolicy(cfg.spend, DjangoSpendLedger())
        if cfg.visitor_spend is not None:
            visitor_spend = MonetaryPolicy(cfg.visitor_spend.applied_to(cfg.spend), DjangoSpendLedger())
    return ChatPolicy(
        messages_per_day=cfg.messages_per_day,
        send_rate=cfg.send_rate,
        admit=import_string(cfg.admit) if cfg.admit else None,
        check_quota=quota if cfg.audience == "public" or cfg.user_daily_token_budget is not None else None,
        visitor_status=visitor_status if cfg.audience == "public" else None,
        max_text_chars=cfg.max_text_chars,
        title_models=tuple(cfg.title_models) or None,
        fallback_prices=cfg.fallback_prices or None,
        default_price=cfg.default_price,
        provider=cfg.provider,
        spend=spend,
        visitor_spend=visitor_spend,
        available=lambda: not chat_config().paused and breaker.available(),
    )


IP_DAY = "cfg_chat:visitor:ip:{ip}:{day}"


def quota(actor, thread, now) -> None:
    """The ready app's cap on a public mount or with a token budget per person (it replaces the plain daily cap, so users keep theirs here too).
    A visitor: the visitors' daily token share (`visitor_daily_token_budget`), `visitor_send_rate` per minute, `visitor_messages` per day, `visitor_ip_messages` per IP per day; over either daily
    cap the answer is `sign_in_required`. A user: `messages_per_day`, as without visitors."""
    from datetime import timedelta

    from django.core.cache import cache

    from django_cfg.apps.tools.chat.models import Message

    cfg = chat_config()
    who = as_actor(actor)
    if who is not None and who.is_visitor:
        if not visitor_breaker.available():
            raise SignInRequired("visitor_budget")  # the visitors' share of the day is spent; signed-in users go on
        if cfg.visitor_send_rate is not None:
            recent = Message.objects.sent_by(who, now - timedelta(seconds=60)).count()
            if recent >= cfg.visitor_send_rate:
                raise QuotaExceeded("send_rate", retry_after=60)
        if Message.objects.sent_by(who, day_start(now)).count() >= cfg.visitor_messages:
            raise SignInRequired(who.label)
        if not who.ip_key:
            raise SignInRequired("ip")  # an unknown address cannot be counted: fail closed
        if who.ip_key:
            slot = IP_DAY.format(ip=who.ip_key, day=now.date().isoformat())
            cache.add(slot, 0, timeout=26 * 3600)
            try:
                used = cache.incr(slot)
            except ValueError:
                cache.set(slot, 1, timeout=26 * 3600)
                used = 1
            if used > cfg.visitor_ip_messages:
                raise SignInRequired("ip")
        return
    if cfg.user_daily_token_budget is not None and actor is not None:
        person = person_breaker(getattr(who.user if who is not None else actor, "pk", actor))
        if person.is_open():
            raise QuotaExceeded("tokens", retry_after=person.seconds_left())
    cap = cfg.messages_per_day
    if cap is not None and Message.objects.sent_by(actor, day_start(now)).count() >= cap:
        raise RateLimited(who.label if who is not None else "")


def visitor_status(actor, now) -> str | None:
    """`quota`'s visitor caps, read-only (for `GET visitor/`): the detail its next send would be refused with, or None.
    Nothing is counted: the per-IP slot is read, never incremented. A request with no live token is checked for the budget only."""
    from django.core.cache import cache

    from django_cfg.apps.tools.chat.models import Message

    cfg = chat_config()
    if not visitor_breaker.available():
        return "visitor_budget"
    who = as_actor(actor)
    if who is None or not who.is_visitor:
        return None
    if Message.objects.sent_by(who, day_start(now)).count() >= cfg.visitor_messages:
        return who.label
    if not who.ip_key:
        return "ip"
    if int(cache.get(IP_DAY.format(ip=who.ip_key, day=now.date().isoformat()), 0) or 0) >= cfg.visitor_ip_messages:
        return "ip"
    return None


def site_of_threads(actor: Any) -> dict:
    """With `ChatConfig(scope_threads_by_site=True)`: the threads of the request's site, and those from before, which name none."""
    return {"site": (getattr(actor, "site", "") or "", "")} if chat_config().scope_threads_by_site else {}


@lru_cache(maxsize=1)
def get_service() -> ChatService:
    from django_cfg.apps.tools.chat.models import Thread

    return ChatService(Thread, policy, on_answer=on_answer, thread_scope=site_of_threads)
