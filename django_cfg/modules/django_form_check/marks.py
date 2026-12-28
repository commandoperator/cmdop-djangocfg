"""The mark of a check: one signed header. The server decides from the signature, never from a field that a visitor can send."""

from __future__ import annotations

import hmac
import time
import uuid
from dataclasses import dataclass
from hashlib import sha256
from typing import Optional
from urllib.parse import unquote, urlsplit

from django.conf import settings
from django.core.exceptions import BadRequest
from django.http.request import RawPostDataException
from django.utils import timezone

HEADER = "X-Form-Check"
KNOWN = "known"  # what an endpoint that reads the mark answers in the same header (FormCheckMiddleware)
WINDOW = 300  # seconds to each side of the clock
LEAD, PROBE = "lead", "probe"


class BadMark(BadRequest):
    """A mark that is wrong, old or used: 400, and nothing is stored. A probe ends here too."""


class Probe(BadMark):
    """The question before the lead: does this endpoint read the mark? Refused on purpose, and nothing to look into."""


@dataclass(frozen=True)
class Mark:
    """The lead in this request is a check. Store it with ``id``, and leave it out of lists, counts, notices and statistics."""

    id: uuid.UUID
    form: str


def _sign(kind: str, run: str, at: str, method: str, path: str, body: bytes) -> str:
    # Sender and receiver are one project, so the key comes out of SECRET_KEY: no new secret to hand around or to lose.
    key = hmac.new(settings.SECRET_KEY.encode(), b"django_cfg.form_check.v1", sha256).digest()
    return hmac.new(key, f"v1\n{kind}\n{run}\n{at}\n{method}\n{path}\n".encode() + body, sha256).hexdigest()


def header(kind: str, run: uuid.UUID, url: str, body: bytes) -> dict[str, str]:
    at = str(int(time.time()))
    return {HEADER: f"v1.{kind}.{run}.{at}.{_sign(kind, str(run), at, 'POST', unquote(urlsplit(url).path) or '/', body)}"}


def _read(request) -> Optional[tuple[str, uuid.UUID]]:
    """Kind and run of a mark whose signature holds; None without a mark; BadMark otherwise."""
    request = getattr(request, "_request", request)  # of the REST framework
    value = request.headers.get(HEADER)
    if value is None:
        return None
    request.form_check_known = True
    try:
        version, kind, run, at, signature = value.split(".")
        run_id, age = uuid.UUID(run), abs(time.time() - int(at))
    except ValueError:
        raise BadMark("form check: not a mark") from None
    try:
        body = request.body
    except RawPostDataException:
        raise RuntimeError("form check: call mark(request) before request.data or request.POST is read") from None
    if version != "v1" or age > WINDOW or not hmac.compare_digest(_sign(kind, run, at, request.method, request.path, body), signature):
        raise BadMark("form check: the signature does not hold")
    return kind, run_id


def signed(request) -> bool:
    """Whether this request carries a good mark; uses nothing up. For a limit that must not count checks as visitors."""
    try:
        return _read(request) is not None
    except BadMark:
        return False


def mark(request) -> Optional[Mark]:
    """None for a visitor. For a check its mark, once. A wrong mark is a 400, so it never becomes a real lead.

    Call it first in the form's view, before the body is parsed.
    """
    from .models import FormCheckRun

    read = _read(request)
    if read is None:
        return None
    kind, run_id = read
    if kind != LEAD:
        raise Probe("form check: a probe")  # the endpoint knows marks; there is no lead in this request
    runs = FormCheckRun.objects.filter(pk=run_id, state=FormCheckRun.State.OPEN)
    if not runs.filter(received_at=None).update(received_at=timezone.now()):
        raise BadMark("form check: this mark was used before, or its run is over")
    return Mark(run_id, runs.values_list("form", flat=True).get())
