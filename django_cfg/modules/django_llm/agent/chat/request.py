"""A request the assistant writes and the person sends: "let me pass this to the team", one press, no form.

    desk = RequestDesk(on_request=store)                    # fn(ChatRequest) -> a reference the person can quote
    ChatKind(..., build_tools=lambda deps: [..., offer_request_tool(desk, deps.user)], payload_kinds=frozenset({..., REQUEST_KIND}))
    urls(service, ..., requests=desk)                       # POST threads/<id>/requests/<request id>

The model calls `offer_request(message)`: a card shows the exact text, the masked contact it goes with, and Send. The tool sends
nothing. The press does, and the rules are here, not in the prompt:

*   What is sent is the text stored with the card. The browser cannot change it, the model cannot after it was shown.
*   The card is the newest of its thread, unsent, and its answer is finished.
*   Contact comes from the account when the person presses. What the account lacks is asked for on the card, never in the chat.
*   One request per card: a second press answers the first result. `ChatRequest.id` is made with the card and never changes, so a
    hook that wrote its row while our own write failed gets the same id again and must answer with the same reference.
*   `RequestRefused(reason)` is the project's no, shown on the card, which it ends. `RequestRefused(reason, again=True)` is "not now": the
    reason is shown and the button stays. Any other exception is "not sent, try again".

For signed-in people. A visitor has no account to take the contact from: give their kind `request_human_tool` (`chat.handoff`).
"""

from __future__ import annotations

import logging
import uuid
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from asgiref.sync import sync_to_async
from django.core.cache import cache
from django.db import transaction
from django.utils import timezone
from pydantic import BaseModel
from pydantic_ai import ModelRetry, RunContext, ToolReturn

from django_cfg.modules.django_llm.agent.capabilities.closing_tools import NO_CARD, closes_answer
from django_cfg.modules.django_llm.agent.capabilities.press_cards import press_card
from django_cfg.modules.django_llm.agent.chat.actor import as_actor
from django_cfg.modules.django_llm.agent.chat.errors import InvalidTurn, NotFound, QuotaExceeded
from django_cfg.modules.django_llm.agent.chat.handoff import Consent, clean_contact, strip_contact
from django_cfg.modules.django_llm.agent.runtime.ui_payloads import UiPayload

log = logging.getLogger(__name__)

REQUEST_KIND = "request_confirm"  # the card's payload kind
CONTACT_FIELDS = ("name", "email", "phone")
SENT, REFUSED = "sent", "refused"
LATER = "later"  # only an answer to the press, never stored: the card stays open

TOOL_ANSWER = (
    "The card with your text is shown. NOTHING IS SENT YET: only the person can send it, with the button on the card. "
    "Say in one sentence that they can send it there. If they agree in words, ask them to press the button; never say that it was sent."
)


class RequestRefused(Exception):
    """The project does not take this request. `reason` is shown to the person (and told to the model), so write it for them.
    `again=True`: not now, such as "too many within the hour". The card keeps its text and its button."""

    def __init__(self, reason: str, *, again: bool = False):
        super().__init__(reason)
        self.again = again
        self.reason = " ".join(str(reason).split())[:300]


@dataclass(frozen=True)
class ChatRequest:
    """What `on_request` gets. Everything but the contact and `page` was fixed when the card was drawn."""

    id: uuid.UUID  # the key: a repeated call with a known id answers the known reference
    user: Any
    site: str
    kind: str
    thread_id: uuid.UUID
    text: str
    contact: dict  # name, email, phone: those that are there
    data: dict = field(default_factory=dict)  # what `check_data` returned
    context: dict = field(default_factory=dict)  # the thread's stored context
    changed: tuple[str, ...] = ()  # the contact fields the person typed on the card
    language: str = ""  # of the card, as the browser says
    page: str = ""  # path of the page, no query, as the browser says
    consent_version: str = ""
    ip: str = ""  # where the press came from, as `ip_of` of the mount says, for a limit of yours; the ready chat widens IPv6 to its /64


def account_contact(user: Any) -> dict:
    """Name, email and phone of the account; what is missing is left out."""
    email = str(getattr(user, "email", "") or "").strip()
    found = {
        "name": str(getattr(user, "first_name", "") or "") + " " + str(getattr(user, "last_name", "") or ""),
        "email": "" if email.endswith(".local") else email,  # GitHub without a verified email: `<name>@github.local`
        "phone": str(getattr(user, "phone", "") or ""),
    }
    return {key: " ".join(value.split()) for key, value in found.items() if value.strip()}


def masked(contact: Mapping[str, str]) -> list[str]:
    """The email and the phone as the card shows them: enough to recognise, too little for the thread to leak."""
    out = []
    if email := contact.get("email"):
        local, _, domain = email.partition("@")
        out.append(f"{local[:1]}•••@{domain}")
    if phone := contact.get("phone"):
        out.append(f"••• {phone[-2:]}")
    return out


@dataclass
class RequestDesk:
    """`data_schema` and `check_data` put the project's own object on the card, fixed when it is drawn: the model names it, the
    server checks it. `check_data(user, data)` returns the dict to store; `label` in it is shown. It may raise `RequestRefused`."""

    on_request: Callable[[ChatRequest], Any]
    recipient: str | Mapping[str, str] = ""  # who gets it, shown on the card: one text or `{language: text}`
    consent: Consent | None = None  # shown above the button; the press agrees to it
    data_schema: type[BaseModel] | None = None
    check_data: Callable[[Any, Any], Mapping[str, Any]] | None = None
    contact_of: Callable[[Any], dict] = account_contact
    # In the ready chat the account supplies the contact. Only fields requested on the card may be filled in.
    account_fields: tuple[str, ...] | None = field(default=None, kw_only=True)
    write_yourself: str | Callable[[Any, dict], str | None] | None = None  # a link: the project's own form
    min_chars: int = 20
    max_chars: int = 1000
    per_day: int = 5
    _now: Callable[[], datetime] = field(default=timezone.now, repr=False)

    # ── the card ──────────────────────────────────────────────────────────────────────────────────────────────────────

    def _known_contact(self, user: Any) -> dict:
        known = self.contact_of(user)
        if self.account_fields is None:
            return known
        return {key: value for key, value in known.items() if key in self.account_fields}

    def draw(self, user: Any, text: str, data: Any = None) -> dict:
        """The card's data. Raises `ModelRetry` for a text the model has to write again."""
        text = strip_contact(" ".join(str(text).split()), {}, limit=self.max_chars)
        if len(text) < self.min_chars:
            raise ModelRetry(f"The message is too short: write at least {self.min_chars} characters in the person's name, with what they need.")
        about: dict = {}
        if self.data_schema is not None:
            about = dict(self.check_data(user, data)) if self.check_data is not None else data.model_dump(mode="json")
        contact = self._known_contact(user)
        card: dict[str, Any] = {"id": str(uuid.uuid4()), "text": text, "contact": masked(contact)}
        if not contact.get("email") and not contact.get("phone"):
            card["asks"] = [key for key in ("email", "phone") if self.account_fields is None or key in self.account_fields]
        if self.recipient:
            texts = {"": self.recipient} if isinstance(self.recipient, str) else dict(self.recipient)
            card["recipient"] = next(iter(texts.values()))
            if "" not in texts:
                card["recipients"] = texts
        if self.consent is not None:
            card["consent"] = self.consent.payload()
        if about:
            card["about"] = about
        link = self.write_yourself(user, about) if callable(self.write_yourself) else self.write_yourself
        if link:
            card["write_url"] = str(link)
        return card

    # ── the press ─────────────────────────────────────────────────────────────────────────────────────────────────────

    def send(self, service, actor, thread_id: uuid.UUID, request_id: uuid.UUID, raw: Any, *, ip: str = "") -> dict:
        """Send the request on the card. Returns `{state, reference?, reason?}`: `sent`, or with the project's reason `refused` or `later`."""
        who = as_actor(actor)
        if who is None or not who.is_user:
            raise NotFound(str(request_id))
        thread = service.get(actor, thread_id)
        raw = raw if isinstance(raw, dict) else {}
        try:
            with transaction.atomic():
                message, index, newest = self._locked_card(service, thread, request_id)
                card = message.parts[index]["data"]
                if card.get("state") in (SENT, REFUSED):
                    return self._answer(card)
                if not newest:
                    raise InvalidTurn("request", "superseded", status=409)
                try:
                    # Roll back the hook's writes on refusal, but hold the card lock until the decision is stored.
                    with transaction.atomic():
                        request = self._request(who, thread, request_id, card, raw, ip)
                        self._check_cap(who.user)
                        reference = self.on_request(request)
                except RequestRefused as no:
                    if no.again:
                        return {"state": LATER, "reason": no.reason}
                    card = self._store(service, message, index, {"state": REFUSED, "reason": no.reason})
                    return self._answer(card)
                card = self._store(service, message, index, {"state": SENT, "reference": str(reference or "")[:120]})
        except (InvalidTurn, NotFound, QuotaExceeded):
            raise
        except Exception as exc:
            log.error("chat: a request was not sent, on_request failed (%s)", type(exc).__name__)  # no message: it may quote the contact
            raise InvalidTurn("request", "not_sent", status=503) from None
        self._count(who.user)
        return self._answer(card)

    @staticmethod
    def _answer(card: dict) -> dict:
        return {key: card[key] for key in ("state", "reference", "reason") if card.get(key)}

    def _locked_card(self, service, thread, request_id) -> tuple[Any, int, bool]:
        """The locked answer that holds the card, its index, and whether it is the newest card of the thread."""
        from django_cfg.modules.django_llm.agent.chat import turn as rules

        newest = True
        for row in service.message_model.objects.in_thread(thread).filter(role=rules.Role.ASSISTANT).order_by("-seq")[:50]:
            for index in range(len(row.parts or []) - 1, -1, -1):
                part = row.parts[index]
                if not isinstance(part, dict) or part.get("kind") != REQUEST_KIND:
                    continue
                if (part.get("data") or {}).get("id") == str(request_id):
                    locked = service.message_model.objects.select_for_update().get(pk=row.pk)
                    if locked.status == rules.Status.RUNNING:  # its end would rewrite `parts` and lose the mark
                        raise InvalidTurn("request", "running", status=409)
                    return locked, index, newest
                newest = False
        raise NotFound(str(request_id))

    @staticmethod
    def _store(service, message, index: int, patch: dict) -> dict:
        parts = list(message.parts)
        card = {**parts[index]["data"], **patch}
        parts[index] = {**parts[index], "data": card}
        service.message_model.objects.filter(pk=message.pk).update(parts=parts)
        return card

    def _request(self, who, thread, request_id, card: dict, raw: dict, ip: str = "") -> ChatRequest:
        if self.consent is not None and (raw.get("consent") is not True or raw.get("consent_version") != card.get("consent", {}).get("version")):
            raise InvalidTurn("consent", "required")
        known = self._known_contact(who.user)
        given = raw.get("contact") if isinstance(raw.get("contact"), dict) else {}
        typed = {key: given[key] for key in CONTACT_FIELDS if isinstance(given.get(key), str) and given[key].strip()}
        if self.account_fields is not None:
            # An older card may have asked for a field that is no longer enabled.
            asked = card.get("asks", ())
            typed = {key: value for key, value in typed.items() if key in self.account_fields and key in asked and key not in known}
        contact = clean_contact({**known, **typed}, CONTACT_FIELDS)
        page, language = raw.get("page"), raw.get("language")
        return ChatRequest(
            id=request_id, user=who.user, site=getattr(who, "site", "") or "", kind=getattr(thread, "kind", "") or "", thread_id=thread.pk,
            text=card["text"], contact=contact, data=dict(card.get("about") or {}), context=dict(getattr(thread, "context", None) or {}),
            changed=tuple(key for key in CONTACT_FIELDS if key in typed and contact.get(key) != known.get(key)),
            language=language[:16] if isinstance(language, str) else "",
            page=page.split("?")[0].split("#")[0][:300] if isinstance(page, str) and page.startswith("/") and not page.startswith("//") else "",
            consent_version=self.consent.version if self.consent is not None else "", ip=ip,
        )

    def _cap_key(self, user) -> str:
        return f"chat:requests:{user.pk}:{self._now():%Y%m%d}"

    def _check_cap(self, user) -> None:
        try:
            sent = int(cache.get(self._cap_key(user), 0) or 0)
        except Exception:  # noqa: BLE001 - without the cache there is no cap, but the person is heard
            sent = 0
        if sent >= self.per_day:
            raise QuotaExceeded("requests", retry_after=3600)

    def _count(self, user) -> None:
        try:
            cache.add(self._cap_key(user), 0, timeout=2 * 86400)
            cache.incr(self._cap_key(user))
        except Exception as exc:  # noqa: BLE001 - the request is sent; the count is a brake, not a record
            log.warning("chat: the request was not counted (%s)", type(exc).__name__)


def offer_request_tool(desk: RequestDesk, user: Any) -> Callable[..., Any]:
    """The tool for a signed-in `user` (the kind passes it from its deps)."""

    async def draw(message: str, about: Any) -> ToolReturn:
        try:
            card = await sync_to_async(desk.draw)(user, message, about)
        except RequestRefused as no:
            return ToolReturn(return_value=f"No card is shown, this request is not possible: {no.reason} Tell the person so.", metadata=NO_CARD)
        return ToolReturn(return_value=TOOL_ANSWER, metadata=UiPayload(REQUEST_KIND, card))

    doc = """Write a request to the team in the person's name and show it on a card with a Send button. Call it when they want
        something you cannot do yourself: a viewing, a quote, a call back, a question for a human. It sends nothing.

        Args:
            message: The request as the person would write it, complete, in their language. No emails or phone numbers.
        """

    if desk.data_schema is None:

        async def offer_request(ctx: RunContext[Any], message: str) -> ToolReturn:
            return await draw(message, None)

    else:

        async def offer_request(ctx: RunContext[Any], message: str, about: Any) -> ToolReturn:
            return await draw(message, about)

        offer_request.__annotations__["about"] = desk.data_schema  # the project's own schema, seen by the model
        doc = doc.rstrip() + "\n            about: What the request is about.\n        "
    offer_request.__doc__ = doc
    return press_card(closes_answer(offer_request))


def card_notes(parts: Any) -> str:
    """What became of the cards of an answer, for the model's history: it must not offer again what was sent, nor call a shown card sent."""
    from django_cfg.modules.django_llm.agent.chat.handoff import PART_KIND

    notes = []
    for part in parts or []:
        if not isinstance(part, dict) or part.get("kind") not in (REQUEST_KIND, PART_KIND):
            continue
        data = part.get("data") or {}
        what = "request card" if part["kind"] == REQUEST_KIND else "contact form"
        if data.get("state") == SENT:
            reference = f", reference {data['reference']}" if data.get("reference") else ""
            notes.append(f"[System note: the person sent the {what}{reference}.]")
        elif data.get("state") == REFUSED:
            notes.append(f"[System note: the {what} was not accepted: {data.get('reason', '')}]")
        else:
            notes.append(f"[System note: the {what} was shown and is not sent.]")
    return "\n".join(notes)
