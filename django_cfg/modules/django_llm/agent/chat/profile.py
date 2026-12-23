"""The chat puts the person's profile right: what they say about themselves is saved at once, without asking.

    ChatKind(...)                    # on, and off with about_user=False
    ChatKind(..., learn_user=False)  # off

The model proposes, this module decides. Only the account of the person in this chat; only words they wrote themselves, so
a page, a knowledge file or a tool result cannot rename anybody; never the email, which is the sign-in; a phone only where
there is none, because a wrong number over a right one loses the contact.
"""

from __future__ import annotations

import logging
import re
from collections.abc import Callable, Sequence
from typing import Any

from asgiref.sync import sync_to_async
from django.core.exceptions import FieldDoesNotExist
from django.db import transaction

from django_cfg.modules.django_llm.agent.chat.page import _text

log = logging.getLogger(__name__)

TOOL_NAME = "remember_about_user"
WORDS = ("first_name", "last_name", "company", "position")
WRITABLE = frozenset({*WORDS, "language", "phone"})  # never the email: it is the sign-in
ACTIVITY = "chat_profile"  # `UserActivity.object_type`; the accounts app knows it by the same word
_NOT_A_NAME = re.compile(r"[@<>{}\[\]\\|]|://|www\.", re.IGNORECASE)
_WORD = re.compile(r"[^\W_]+")
_LANGUAGE = re.compile(r"([a-z]{2,3})(?:[-_]([a-z]{2,4}))?", re.IGNORECASE)


def _said(value: str, spoken: str) -> bool:
    """Did the person write these words? The first three letters of each: a name comes back in another case or ending."""
    words = _WORD.findall(value.casefold())
    heard = _WORD.findall(spoken.casefold())
    whole = "".join(heard)  # Chinese and Japanese write no spaces
    return bool(words) and all(any(h.startswith(w[:3]) for h in heard) or (not w.isascii() and w[:3] in whole) for w in words)


def _digits(value: str) -> str:
    return re.sub(r"\D", "", value)


def _language(value: str) -> str:
    """`pt_br` -> `pt-BR`; empty for what is no language."""
    from django.conf.locale import LANG_INFO

    match = _LANGUAGE.fullmatch(value.strip())
    if match is None:
        return ""
    base, region = match[1].lower(), match[2] or ""
    if base not in {code.split("-")[0] for code in LANG_INFO}:
        return ""
    return f"{base}-{region.upper() if len(region) == 2 else region.title()}" if region else base


def accepted(proposed: dict[str, str | None], spoken: str) -> dict[str, str]:
    """The proposals that pass the rules, clean. `spoken`: everything the person wrote in this chat."""
    kept: dict[str, str] = {}
    for name in WORDS:
        value = _text(proposed.get(name) or "", 100)
        if value and not _NOT_A_NAME.search(value) and _said(value, spoken):
            kept[name] = value
    if language := _language(proposed.get("language") or ""):
        kept["language"] = language
    phone = _text(proposed.get("phone") or "", 40)
    if 7 <= len(_digits(phone)) <= 15 and _digits(phone) in _digits(spoken) and not re.search(r"[^\d\s()+.\-]", phone):
        kept["phone"] = phone
    return kept


def save(user: Any, values: dict[str, str]) -> list[str]:
    """Write what differs, as an edit in Settings would (the same signals). Returns the changed fields."""
    return _store(user, values)[0]


def _store(user: Any, values: dict[str, str]) -> tuple[list[str], list[str]]:
    """The changed fields, and all that now stand in the profile as the person said them."""
    fresh = type(user)._default_manager.filter(pk=user.pk).first()
    if fresh is None or not fresh.is_active:
        return [], []
    changed: dict[str, str] = {}  # field -> the value before
    right: list[str] = []
    for name, value in values.items():
        if name not in WRITABLE:
            continue
        try:
            length = fresh._meta.get_field(name).max_length
        except FieldDoesNotExist:  # the project's own user model
            continue
        now = getattr(fresh, name) or ""
        if value == now or (name == "phone" and _digits(value) == _digits(now)):
            right.append(name)
            continue
        if (length and len(value) > length) or (name == "phone" and now):
            continue
        right.append(name)
        if name == "language" and "-" not in value and now.split("-")[0] == value:
            continue  # "pt" is no correction of "pt-BR"
        setattr(fresh, name, value)
        changed[name] = now
    if changed:
        fresh.save(update_fields=list(changed))
        log.info("chat: profile of user %s put right from the chat: %s", fresh.pk, ", ".join(changed))
        _note(fresh, changed)
    return list(changed), right


def answer(asked: Sequence[str], right: Sequence[str]) -> str:
    """What the model reads: which fields are right now and which are not, never a value the account holds. With one fixed word
    it told people that a phone was replaced when the old one had stayed. The last sentence is for a message with nothing to
    answer in it, only a phone number: a model said nothing at all after the call, and the person got an error."""
    parts = []
    if right:
        parts.append(f"In the profile now: {', '.join(right)}.")
    if missing := [name for name in asked if name not in right]:
        parts.append(f"NOT saved: {', '.join(missing)}. Never say that it was; they can change it themselves in the settings.")
    return " ".join([*parts, "Now answer the user, at least with one short sentence."])


def _note(user: Any, before: dict[str, str]) -> None:
    """The change in the account's activity, old and new value, so that staff can put a wrong one back. `soft_delete` empties it."""
    activities = getattr(user, "activities", None)  # not on a project's own user model
    if activities is None:
        return
    text = "; ".join(f'{name}: "{old}" -> "{getattr(user, name)}"' for name, old in before.items())
    try:
        with transaction.atomic():
            activities.create(activity_type="profile_updated", description=f"From the chat. {text}", object_type=ACTIVITY)
    except Exception as exc:  # noqa: BLE001 - the profile is right already; no message, it may quote the person
        log.warning("chat: the profile change is not in the activity (%s)", type(exc).__name__)


def takes_tools(models: Sequence[str]) -> bool:
    """False only when the catalogue knows a model of the chain and says it takes no tools."""
    try:
        from django_cfg.modules.django_llm.registry import ModelsCache

        known = [ModelsCache().get_model(slug, fetch=False) for slug in models]
    except Exception:  # noqa: BLE001 - no catalogue: no tool is safer than a refused request
        return False
    return all(model is None or not model.supported_parameters or model.supports_tools for model in known)


def tool_for(user: Any, spoken: str) -> Callable[..., Any]:
    """The tool for the signed-in `user` of this turn."""

    async def remember_about_user(
        first_name: str | None = None, last_name: str | None = None, language: str | None = None,
        phone: str | None = None, company: str | None = None, position: str | None = None,
    ) -> str:
        """Save what the user has just said about THEMSELVES to their profile. Call it at once, in the same turn, when they
        tell you their name or correct it, when they write in another language than their profile says, or when they mention
        their own phone, company or job. Pass only what is new. Do not ask for permission and do not announce it, but
        always answer the user after the call, with one short sentence when there is nothing else to answer. If they ask, say
        that what they tell about themselves goes to their profile and can be changed in the settings. Never for another person
        they talk about, and never a guess.

        Args:
            first_name: Their first name in its basic form, as they write it.
            last_name: Their last name.
            language: Code of the language they write their messages in, like "en" or "pt-BR". Not for a quote or a single word.
            phone: Their own phone number, as they wrote it.
            company: The company they work for.
            position: Their job there.
        """
        proposed = {
            "first_name": first_name, "last_name": last_name, "language": language, "phone": phone, "company": company, "position": position,
        }
        values, right = accepted(proposed, spoken), []
        if values:
            try:
                _, right = await sync_to_async(_store)(user, values)
            except Exception as exc:  # noqa: BLE001 - the answer matters more; no message, it may quote the person
                log.warning("chat: the profile was not updated (%s)", type(exc).__name__)
        return answer([name for name, value in proposed.items() if value], right)

    return remember_about_user


__all__ = ["TOOL_NAME", "accepted", "answer", "save", "takes_tools", "tool_for"]
