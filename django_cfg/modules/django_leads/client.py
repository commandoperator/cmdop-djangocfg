"""Signing and sending, for a project that keeps the waiting leads on its own rows. No table and no queue here.

    body = prepare(lead)        # once; keep these bytes and repeat them
    result = send(body)         # SENT: empty the body. LATER: again. REFUSED: this lead stops. BLOCKED: stop the run, all wait
"""

from __future__ import annotations

import hmac
import json
import logging
import time
from dataclasses import dataclass, replace
from enum import Enum
from hashlib import sha256
from typing import Optional

import httpx

from django_cfg.core import egress

from .__cfg__ import LeadReceiver, receivers_of
from .types import SHARED, Lead, _cut
from .visit import WIRE_LIMIT

logger = logging.getLogger("django_cfg.modules.django_leads")

LEAD_PATH, ERASE_PATH, CHECK_PATH, HEALTH_PATH = "/intake/v1/lead", "/intake/v1/erase", "/intake/v1/check", "/intake/v1/health"
LIMIT = 64 * 1024  # what the receiver reads of one body


class Outcome(str, Enum):
    SENT = "sent"            # it is there, now or already before
    LATER = "later"          # nobody's fault that a person can mend: send the same body again
    REFUSED = "refused"      # this body will never be taken: a person looks at the lead
    BLOCKED = "blocked"      # no lead will be taken: the key, the clock or the address is wrong. Keep all, raise the alarm


@dataclass(frozen=True)
class Result:
    outcome: Outcome
    status: Optional[int] = None  # None: no answer
    reason: str = ""
    visit: str = ""  # stored, dropped or none; empty from a receiver that does not say

    def __bool__(self) -> bool:
        return self.outcome is Outcome.SENT


def prepare(lead: Lead, *, visit: bool = False) -> bytes:
    """The body to keep and to send. When all of it is longer than the receiver reads, the visit goes first, then the details are cut, then the message.

    ``visit`` as in ``LeadReceiver.visit``: a receiver that does not know the field refuses the lead.
    """
    row = lead.model_dump(mode="json", by_alias=True, exclude={*SHARED.values(), "visit"}) | {"details": lead.all_details()}
    known = lead.visit if visit else None
    for size, details, message in ((WIRE_LIMIT, 2000, 10_000), (4_096, 2000, 10_000), (0, 500, 10_000), (0, 200, 10_000), (0, 200, 3_000)):
        row.pop("visit", None)
        if known and size:
            row["visit"] = known.wire(size)
        row["details"] = {name: _cut(text, details) for name, text in row["details"].items()}
        row["message"] = _cut(row["message"], message)
        body = json.dumps(row, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
        if len(body) <= LIMIT:
            break
    return body


def sign(secret: bytes, key_id: str, at: str, method: str, path: str, body: bytes) -> str:
    return hmac.new(secret, f"v1\n{key_id}\n{at}\n{method}\n{path}\n".encode() + body, sha256).hexdigest()


def receivers() -> dict[str, LeadReceiver]:
    from django_cfg.core.state.registry import get_current_config

    return receivers_of(get_current_config())


def named(name: str = "") -> LeadReceiver:
    """The receiver of this name, or the one without a name. A wrong name is a fault of the code and never falls back to another receiver."""
    known = receivers()
    if name in known:
        return known[name]
    names = ", ".join(sorted(filter(None, known))) or "none"
    raise LookupError(f"No lead receiver {name!r} in DjangoConfig.lead_receivers (there: {names})" if name else
                      f"DjangoConfig.lead_receiver is not set; name one of lead_receivers (there: {names})")


def _result(status: int, reason: str) -> Result:
    if status in (200, 201, 202):
        return Result(Outcome.SENT, status, reason)
    if status in (408, 425, 429) or status >= 500:
        return Result(Outcome.LATER, status, reason)
    if status in (409, 413, 422):
        return Result(Outcome.REFUSED, status, reason)
    return Result(Outcome.BLOCKED, status, reason)  # 401, a redirect, a page of something else


def _post(path: str, body: bytes, receiver: LeadReceiver, transport: Optional[httpx.BaseTransport]) -> Result:
    at = str(int(time.time()))
    headers = {
        "Content-Type": "application/json", "X-CRM-Key": receiver.key_id, "X-CRM-Time": at,
        "X-CRM-Signature": sign(bytes.fromhex(receiver.secret.get_secret_value()), receiver.key_id, at, "POST", receiver.prefix + path, body),
    }
    options = {"transport": transport} if transport is not None else egress.httpx_kwargs(receiver.url)
    try:
        # A redirect is never followed: the signed lead goes to the configured receiver and nowhere else.
        with httpx.Client(timeout=receiver.timeout, follow_redirects=False, **options) as client:
            answer = client.post(receiver.url + path, content=body, headers=headers)
    except httpx.HTTPError as exc:
        return Result(Outcome.LATER, None, type(exc).__name__)
    visit = ""
    try:
        said = answer.json()
        visit = str(said.get("visit") or "")[:20]
        reason = str(said.get("outcome", ""))[:40]
        if said.get("visit") == "dropped":  # the lead is there; what we said about its visitor broke the receiver's rules
            logger.warning("%s left out the visit of a lead: %s", path, str(said.get("visitField", ""))[:80] or "it names no field")
    except (ValueError, AttributeError):
        reason = ""
        if answer.status_code < 300:  # a page that says 200 to everything is not the receiver
            return Result(Outcome.BLOCKED, answer.status_code, "not the receiver")
    return replace(_result(answer.status_code, reason), visit=visit)


def call(path: str, body: bytes, *, receiver: Optional[LeadReceiver] = None, transport: Optional[httpx.BaseTransport] = None) -> Result:
    """One signed call. Never raises for what the receiver or the network does."""
    receiver = receiver or named()
    if receiver.secret is None:
        return Result(Outcome.BLOCKED, None, "no key in this process")
    result = _post(path, body, receiver, transport)
    level = logging.INFO if result.outcome is Outcome.SENT else logging.WARNING
    # The key names a row of ours; nothing that the person wrote is logged.
    logger.log(level, "%s %s: %s (%s %s)", path, json.loads(body).get("key"), result.outcome.value, result.status or "no answer", result.reason)
    return result


def send(body: bytes, **options) -> Result:
    """Send a prepared lead once."""
    return call(LEAD_PATH, body, **options)


def check(body: bytes, **options) -> Result:
    """Ask the receiver whether it would store this prepared lead. It proves the key, the address and the body, and stores nothing.

    ``Result.visit`` is what would become of the visit. An older receiver does not know the path: ``BLOCKED`` with 404.
    """
    return call(CHECK_PATH, body, **options)


def ask_erasure(key: str, **options) -> Result:
    """Ask the receiver to erase the person behind this key. Nothing calls this by itself."""
    return call(ERASE_PATH, json.dumps({"key": key}).encode(), **options)


def ready(*, receiver: Optional[LeadReceiver] = None, transport: Optional[httpx.BaseTransport] = None) -> bool:
    """Whether a lead would be stored now. Not signed, so it does not prove the key."""
    receiver = receiver or named()
    options = {"transport": transport} if transport is not None else egress.httpx_kwargs(receiver.url)
    try:
        with httpx.Client(timeout=receiver.timeout, follow_redirects=False, **options) as client:
            return client.get(receiver.url + HEALTH_PATH).json().get("ok") is True
    except (httpx.HTTPError, ValueError, AttributeError):
        return False
