"""Lead capture: "talk to a person" (H0). The model calls `request_human`, the widget draws a contact form with the site's consent
text, and the form goes to `POST threads/<id>/handoff`, never through a message: contact never reaches the thread or the model.

    from django_cfg.modules.django_llm.agent.chat.handoff import Consent, HandoffDesk, request_human_tool, PART_KIND

    consent = Consent(text="We pass your contact and this summary to our team.", version="2026-12")
    kind = ChatKind(..., build_tools=lambda deps: [..., request_human_tool(consent)], payload_kinds=frozenset({..., PART_KIND}))
    urls(service, ..., handoff=HandoffDesk(model=Handoff, consent=consent, on_created=notify))

Rules (`@dev/active/chat-public-audience/HANDOFF.md`, "H0 as designed"):

*   The summary is the one the model wrote into the stored `request_human` part of that thread, never the POST body; contact
    values and anything shaped like an email or a phone number are stripped from it.
*   No consent, or consent to another version of the text, stores nothing.
*   One request per card: a retry answers the stored row and notifies nobody again. A person asked for later in the same thread
    draws a new card, which is a new request with its own contact and summary.
*   The row is saved first; `on_created(row, contact)` runs after commit and a failure there is logged without contact.
*   Contact is stored sealed (`seal` / `unseal`): Fernet under a key derived from `SECRET_KEY` (and `SECRET_KEY_FALLBACKS`), or an
    explicit key.
"""

from __future__ import annotations

import base64
import json
import logging
import re
import uuid
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, models, transaction
from django.utils import timezone
from pydantic_ai import RunContext, ToolReturn

from django_cfg.modules.django_llm.agent.capabilities.closing_tools import closes_answer
from django_cfg.modules.django_llm.agent.capabilities.press_cards import press_card
from django_cfg.modules.django_llm.agent.chat.actor import VISITOR_KEY_LENGTH, as_actor
from django_cfg.modules.django_llm.agent.chat.errors import InvalidTurn, NotFound, QuotaExceeded
from django_cfg.modules.django_llm.agent.runtime.ui_payloads import UiPayload

log = logging.getLogger(__name__)

PART_KIND = "request_human"  # the card's payload kind, named after the tool
FIELDS = ("name", "email", "phone", "note")
SUMMARY_CHARS = 600
LIMITS = {"name": 120, "email": 254, "phone": 32, "note": 1000}
REQUESTED = "requested"
STATES = ((REQUESTED, "requested"), ("open", "open"), ("closed", "closed"), ("expired", "expired"))

_PHONE = re.compile(r"^\+?[0-9(][0-9 ()\-.]{4,30}$")
_EMAIL_LIKE = re.compile(r"[^\s@]+@[^\s@]+\.[^\s@]+")
_PHONE_LIKE = re.compile(r"\+?\(?\d[\d ()\-.]{5,}\d")
_LABEL = b"django-cfg chat handoff contact v1"

TOOL_ANSWER = (
    "The contact form is now shown to the visitor. Do not ask for their name, email or phone number in the chat. "
    "Tell them in one sentence that they can leave a request in the form and a person from the team will get back to them."
)


@dataclass(frozen=True)
class Consent:
    """The words the visitor agrees to on the card, and their version. A new text needs a new version: a form sent against an
    older version is refused, so nobody is held to words they did not see."""

    text: str | Mapping[str, str]  # one text, or `{language: text}`; the first is for every other language
    version: str

    def payload(self) -> dict:
        """What the card gets: `text` always, `texts` when there is more than one language (the widget picks the page's)."""
        if isinstance(self.text, str):
            return {"text": self.text, "version": self.version}
        texts = dict(self.text)
        return {"text": next(iter(texts.values())), "version": self.version, "texts": texts}


def request_human_tool(consent: Consent, *, fields: Sequence[str] = FIELDS) -> Callable[..., Any]:
    """The tool a kind lists to offer a person from the team. It draws the card; it never sees or asks for contact."""
    shown = [f for f in fields if f in FIELDS]

    @press_card
    @closes_answer
    async def request_human(ctx: RunContext[Any], summary: str) -> ToolReturn:
        """Show the visitor a form to leave their contact for a person from the team. Call it when they ask for a human, a call
        back, a quote or anything you cannot do yourself.

        Args:
            summary: Two or three sentences for the team: what the visitor needs. No names, emails or phone numbers.
        """
        text = strip_contact(" ".join(str(summary).split()), {})  # the card and the stored part never carry an email or a phone
        data = {"summary": text, "consent": consent.payload(), "fields": shown}
        return ToolReturn(return_value=TOOL_ANSWER, metadata=UiPayload(PART_KIND, data))

    return request_human


# ── sealing ───────────────────────────────────────────────────────────────────────────────────────────────────────────


def _fernet(secret: str):
    from cryptography.fernet import Fernet
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.kdf.hkdf import HKDF

    raw = HKDF(algorithm=hashes.SHA256(), length=32, salt=None, info=_LABEL).derive(secret.encode())
    return Fernet(base64.urlsafe_b64encode(raw))


def _sealer(key: str | None = None):
    from cryptography.fernet import MultiFernet

    secrets = [key] if key else []
    secrets += [settings.SECRET_KEY, *getattr(settings, "SECRET_KEY_FALLBACKS", [])]
    return MultiFernet([_fernet(s) for s in secrets if s])


def seal(contact: dict, key: str | None = None) -> str:
    return _sealer(key).encrypt(json.dumps(contact, ensure_ascii=False).encode()).decode()


def unseal(token: str, key: str | None = None) -> dict:
    return json.loads(_sealer(key).decrypt(token.encode()))


# ── the row ───────────────────────────────────────────────────────────────────────────────────────────────────────────


class AbstractHandoff(models.Model):
    """A visitor's or user's request for a person. The concrete model adds `thread` (a nullable foreign key, `SET_NULL`, so pruning
    a thread keeps the lead; a one-to-one still works and keeps one request per thread). `contact` is sealed; never list it in admin or log it."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)
    state = models.CharField(max_length=16, choices=STATES, default=REQUESTED)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    visitor = models.CharField(max_length=VISITOR_KEY_LENGTH, blank=True, default="", help_text="HMAC of the visitor token, for the per-visitor cap.")
    ip_key = models.CharField(max_length=32, blank=True, default="", help_text="Salted hash of the client IP, for the per-IP cap.")
    site = models.CharField(max_length=64, blank=True, default="")
    kind = models.CharField(max_length=40, blank=True, default="")
    summary = models.TextField(blank=True, default="", help_text="Written by the model for the team; contact stripped.")
    contact = models.TextField(help_text="Sealed JSON {name, email, phone, note}.")
    consent_version = models.CharField(max_length=40)
    consent_language = models.CharField(max_length=16, blank=True, default="", db_default="", help_text="Which of the consent texts the card showed; empty when there is one.")
    page = models.CharField(max_length=300, blank=True, default="", db_default="", help_text="Path of the page the form was sent from, as the browser said; no query.")
    transcript_consent = models.BooleanField(default=False, help_text="Always False in H0: the transcript is never sent.")

    class Meta:
        abstract = True
        ordering = ("-created_at",)


# ── the desk ──────────────────────────────────────────────────────────────────────────────────────────────────────────


def clean_contact(raw: Any, fields: Sequence[str] = FIELDS) -> dict:
    """The submitted contact, validated: at least an email or a phone; unknown keys ignored. Raises `InvalidTurn(field, code)`."""
    raw = raw if isinstance(raw, dict) else {}
    contact: dict[str, str] = {}
    for name in fields:
        value = raw.get(name)
        if value is None:
            continue
        if not isinstance(value, str):
            raise InvalidTurn(name, "invalid")
        value = value.strip() if name == "note" else " ".join(value.split())
        if len(value) > LIMITS[name]:
            raise InvalidTurn(name, "too_long")
        if value:
            contact[name] = value
    if "email" in contact:
        try:
            validate_email(contact["email"])
        except ValidationError:
            raise InvalidTurn("email", "invalid") from None
    if "phone" in contact and (not _PHONE.match(contact["phone"]) or sum(c.isdigit() for c in contact["phone"]) < 6):
        raise InvalidTurn("phone", "invalid")
    if not contact.get("email") and not contact.get("phone"):
        raise InvalidTurn("contact", "required")
    return contact


def strip_contact(summary: str, contact: dict, *, limit: int = SUMMARY_CHARS) -> str:
    """The summary without the submitted values and without anything shaped like an email or a phone number; capped."""
    text = summary or ""
    for name in ("name", "email", "phone"):  # the note is the visitor's own words, not an identifier
        value = contact.get(name, "")
        for piece in {value, *value.split()} if len(value) >= 3 else ():
            if len(piece) >= 3:
                text = re.sub(re.escape(piece), "[removed]", text, flags=re.IGNORECASE)
    text = _EMAIL_LIKE.sub("[removed]", text)
    text = _PHONE_LIKE.sub(_phone_or_keep, text)
    return text[:limit]


def _phone_or_keep(match: re.Match) -> str:
    """A phone number is 9+ digits, or 7+ after a `+`. Budgets (`1.500.000`, `1 500 000`) and dates (`2026-12-08`) stay: the team needs them."""
    found = match.group(0)
    digits = sum(c.isdigit() for c in found)
    return "[removed]" if digits >= 9 or (found.startswith("+") and digits >= 7) else found


@dataclass
class HandoffDesk:
    """What `urls(..., handoff=)` takes: the concrete model, the current consent and the caps. `on_created(row, contact)` runs
    after commit (a CRM, an email, a Telegram note); its failure is logged and the lead stays stored."""

    model: Any
    consent: Consent
    per_actor_day: int = 3
    per_ip_day: int = 10
    fields: tuple[str, ...] = FIELDS
    key: str | None = None
    on_created: Callable[[Any, dict], None] | None = None
    #: `(row, contact, request)` in the transaction that stores the row, in a savepoint of its own: for a table of the same database that must
    #: not miss it. A failure is logged and the row stays; `fields_of_row` can mark it, so that somebody finds it again.
    on_stored: Callable[[Any, dict, Any], None] | None = None
    fields_of_row: Mapping[str, Any] = field(default_factory=dict)
    _now: Callable[[], datetime] = field(default=timezone.now, repr=False)

    def submit(self, service, actor, thread_id: uuid.UUID, raw: Any, *, request: Any = None) -> tuple[Any, bool]:
        """Store the request of `actor` on its thread. Returns `(row, created)`; a second call for the same card returns its row."""
        who = as_actor(actor)
        if who is None or not (who.is_user or who.is_visitor):
            raise NotFound(str(thread_id))
        thread = service.get(actor, thread_id)
        found = self._request_part(service, thread)
        existing = self._latest(thread)
        if existing is not None and (found is None or self._is_sent(*found) or self._one_per_thread):
            return existing, False
        raw = raw if isinstance(raw, dict) else {}
        if raw.get("consent") is not True or raw.get("consent_version") != self.consent.version:
            raise InvalidTurn("consent", "required")
        contact = clean_contact(raw, self.fields)
        if found is None:
            raise InvalidTurn("thread", "no_request", status=409)
        message, index = found
        now = self._now()
        self._check_caps(who, now)
        summary = strip_contact(str((message.parts[index].get("data") or {}).get("summary") or ""), contact)
        try:
            with transaction.atomic():
                message = service.message_model.objects.select_for_update().get(pk=message.pk)
                if self._is_sent(message, index):  # a concurrent submit of this card won
                    existing = self._latest(thread)
                    if existing is not None:
                        return existing, False
                row = self.model.objects.create(
                    thread=thread,
                    created_at=now,
                    owner=who.user if who.is_user else None,
                    visitor=who.visitor or "",
                    ip_key=who.ip_key or "",
                    site=getattr(who, "site", "") or "",
                    kind=getattr(thread, "kind", "") or "",
                    summary=summary,
                    contact=seal(contact, self.key),
                    consent_version=self.consent.version,
                    **self._said_by_the_card(raw),
                    **self.fields_of_row,
                )
                self._mark_sent(service, message, index)
                if self.on_stored is not None:
                    self._stored(row, contact, request)
        except IntegrityError:  # a one-to-one model and a concurrent submit won
            existing = self._latest(thread)
            if existing is None:
                raise
            return existing, False
        if self.on_created is not None:
            transaction.on_commit(lambda: self._notify(row, contact))
        return row, True

    def _stored(self, row, contact: dict, request: Any) -> None:
        try:
            with transaction.atomic():
                self.on_stored(row, contact, request)
        except Exception as exc:  # noqa: BLE001 - the request is stored; what goes with it never costs the person theirs
            log.error("chat: request %s was stored, and what goes with it failed (%s)", row.pk, type(exc).__name__)

    def _said_by_the_card(self, raw: dict) -> dict:
        """The consent's language (only one we offer) and the page's path. Both are the browser's word: facts for the team, never a permission."""
        language, page = raw.get("consent_language"), raw.get("page")
        known = {} if isinstance(self.consent.text, str) else self.consent.text
        path = page.split("?")[0].split("#")[0][:300] if isinstance(page, str) and page.startswith("/") and not page.startswith("//") else ""
        return {"consent_language": language if isinstance(language, str) and language in known else "", "page": path}

    def _latest(self, thread) -> Any:
        return self.model.objects.filter(thread=thread).order_by("-created_at").first()

    @property
    def _one_per_thread(self) -> bool:
        return bool(self.model._meta.get_field("thread").one_to_one)

    @staticmethod
    def _is_sent(message, index: int) -> bool:
        parts = message.parts or []
        return index < len(parts) and (parts[index].get("data") or {}).get("state") == "sent"

    def _request_part(self, service, thread) -> tuple[Any, int] | None:
        from django_cfg.modules.django_llm.agent.chat import turn as rules

        rows = service.message_model.objects.in_thread(thread).filter(role=rules.Role.ASSISTANT).order_by("-seq")[:50]
        for row in rows:
            parts = row.parts or []
            for index in range(len(parts) - 1, -1, -1):
                part = parts[index]
                if isinstance(part, dict) and part.get("kind") == PART_KIND:
                    return row, index
        return None

    @staticmethod
    def _mark_sent(service, message, index: int) -> None:
        """Called under the answer's row lock: an answer still running would rewrite `parts` when it finishes and lose the mark, so it
        refuses (409 `running`; the card waits for the end of the answer)."""
        from django_cfg.modules.django_llm.agent.chat import turn as rules

        if message.status == rules.Status.RUNNING:
            raise InvalidTurn("thread", "running", status=409)
        parts = list(message.parts or [])
        part = dict(parts[index])
        part["data"] = {**(part.get("data") or {}), "state": "sent"}
        parts[index] = part
        service.message_model.objects.filter(pk=message.pk).update(parts=parts)

    def _check_caps(self, who, now: datetime) -> None:
        day = now.replace(hour=0, minute=0, second=0, microsecond=0)
        today = self.model.objects.filter(created_at__gte=day)
        mine = today.filter(owner=who.user) if who.is_user else today.filter(visitor=who.visitor)
        if mine.count() >= self.per_actor_day:
            raise QuotaExceeded("handoff", retry_after=3600)
        if who.is_visitor and not who.ip_key:
            raise QuotaExceeded("handoff ip", retry_after=3600)  # an unknown address cannot be counted: fail closed
        if who.ip_key and today.filter(ip_key=who.ip_key).count() >= self.per_ip_day:
            raise QuotaExceeded("handoff ip", retry_after=3600)

    def _notify(self, row, contact: dict) -> None:
        try:
            self.on_created(row, contact)
        except Exception as exc:  # noqa: BLE001 - the lead is stored; a hook never loses it or turns it into a 500
            log.error("chat: handoff hook failed for %s (%s)", row.pk, type(exc).__name__)  # no message: it may quote the contact
