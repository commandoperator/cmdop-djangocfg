"""A program that a person connected: one row, looked at on every call, ended one by one.

The tokens stay signed and stored nowhere. They carry the id of their row, and the row says whether the connection still stands.
The person's API key is another thing and stays the only key: this module makes none.

A project may decide about each connection, with ``MCPOAuthConfig.grant_terms``, a dotted path to::

    def terms(user, client: GrantClient, choice, began_by: str) -> GrantTerms:
        project = ...                                   # judge `choice`: it is a wish that the browser sent
        if not may_connect(user, project):
            raise GrantRefused("You cannot connect programs to this project.")
        return GrantTerms(value=f"project:{project.pk} read", expires_at=timezone.now() + timedelta(days=90))

``value`` is never interpreted and never changed here. A tool reads it with ``current_grant()``; whether the person still may is for
the tool to ask on every call.
"""

from __future__ import annotations

import contextvars
import hashlib
import json
import logging
import re
import time
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any, Iterator, Optional
from uuid import UUID

from django.db import DatabaseError, router, transaction
from django.db.models import Q
from django.utils import timezone

logger = logging.getLogger(__name__)

MAX_VALUE = 200
MAX_CHOICE = 2048
USED_EVERY = timedelta(minutes=10)
#: A consent whose code was never fetched is no connection.
PENDING = timedelta(hours=1)


class GrantRefused(Exception):
    """The project says no to this person or program. ``reason`` is shown to them."""

    def __init__(self, reason: str = "This connection is not allowed."):
        super().__init__(reason)
        self.reason = reason


class TermsUnavailable(Exception):
    """The project's function failed or answered with something else. No connection is made."""


@dataclass(frozen=True)
class GrantTerms:
    #: Up to 200 characters that mean something to the project.
    value: str = ""
    #: The connection ends by itself then, and its tokens with it.
    expires_at: Optional[datetime] = None


@dataclass(frozen=True)
class GrantClient:
    """The program that asks. The name is its own word; ``verified`` means that ``host`` published the program's document."""

    name: str
    host: str = ""
    verified: bool = False


@dataclass(frozen=True)
class Grant:
    """What a tool may know about the connection that calls it."""

    id: str
    value: str
    client: str
    expires_at: Optional[datetime]


_current: contextvars.ContextVar[Optional[Grant]] = contextvars.ContextVar("django_cfg_mcp_grant", default=None)


def current_grant() -> Optional[Grant]:
    """The connection behind this call; ``None`` for a caller with a key, and outside of a call."""
    return _current.get()


@contextmanager
def calling(user: Any) -> Iterator[None]:
    token = _current.set(getattr(user, "mcp_grant", None))
    try:
        yield
    finally:
        _current.reset(token)


# -- the project's word ------------------------------------------------------------------

def read_choice(value: Any) -> Any:
    """What the consent page or the button sent along. ``ValueError`` when it is too much."""
    if len(json.dumps(value, ensure_ascii=False).encode()) > MAX_CHOICE:
        raise ValueError(f"`choice` is over {MAX_CHOICE} bytes")
    return value


def terms_for(profile: Any, user: Any, client: GrantClient, choice: Any, began_by: str) -> GrantTerms:
    path = getattr(profile.oauth, "grant_terms", None)
    if not path:
        return GrantTerms()
    try:
        from django.utils.module_loading import import_string

        terms = import_string(path)(user, client, choice, began_by)
        if not isinstance(terms, GrantTerms) or not isinstance(terms.value, str) or len(terms.value) > MAX_VALUE:
            raise TypeError(f"it has to answer with GrantTerms and a value of at most {MAX_VALUE} characters")
        if terms.expires_at is not None and (timezone.is_naive(terms.expires_at) or terms.expires_at <= timezone.now()):
            raise ValueError("expires_at has to be aware and ahead")
        return terms
    except GrantRefused:
        raise
    except Exception as exc:
        logger.exception("MCP: grant_terms %s failed; no connection is made", path)
        raise TermsUnavailable(path) from exc


# -- the row -----------------------------------------------------------------------------

def _generations(user: Any) -> tuple[int, int]:
    from .oauth import key_generation, session_generation

    return key_generation(user.pk), session_generation(user)


def standing() -> Q:
    return Q(started_at__isnull=False, ended_at__isnull=True) & (Q(expires_at__isnull=True) | Q(expires_at__gt=timezone.now()))


def begin(profile: Any, user: Any, client: GrantClient, choice: Any, began_by: str) -> Any:
    """The row of a connection that was allowed and has not fetched its token yet. Raises ``GrantRefused`` or ``TermsUnavailable``."""
    from .models import MCPConnection

    terms = terms_for(profile, user, client, choice, began_by)
    MCPConnection.objects.filter(user_id=user.pk, started_at__isnull=True, created_at__lt=timezone.now() - PENDING).delete()
    kg, sg = _generations(user)
    return MCPConnection.objects.create(
        user_id=user.pk, profile=profile.name, client_name=client.name[:200], client_host=client.host[:255], began_by=began_by,
        value=terms.value, expires_at=terms.expires_at, key_generation=kg, session_generation=sg,
    )


def start(connection_id: Any, profile: Any, user: Any, *, client_name: str = "") -> Any:
    """The program has come for its token, once. ``None`` when the row is gone, ended, was begun before the person signed out everywhere, or has started."""
    from .models import MCPConnection

    row = MCPConnection.objects.filter(pk=_uuid(connection_id), user_id=user.pk, profile=profile.name, started_at__isnull=True, ended_at__isnull=True).first()
    if row is None or (row.key_generation, row.session_generation) != _generations(user):
        return None
    if row.expires_at is not None and row.expires_at <= timezone.now():
        return None
    row.started_at = timezone.now()
    if client_name and not row.client_name and not _TRANSPORT.match(client_name):
        row.client_name = client_name[:200]
    if not MCPConnection.objects.filter(pk=row.pk, started_at__isnull=True, ended_at__isnull=True).update(started_at=row.started_at, client_name=row.client_name):
        return None
    return row


#: What fetches a setup code for the program. It names the transport, and a person cannot tell two programs apart by it.
_TRANSPORT = re.compile(r"^(curl|wget|python|okhttp|node|undici|go-http-client|mozilla|powershell)\b", re.IGNORECASE)


def introduced(grant: Optional[Grant], params: Any) -> None:
    """The program says its name in ``initialize``. Kept for a connection that has none, as one by a setup code: a label for the person's list and no proof."""
    from .models import MCPConnection

    if grant is None or (grant.client and not _TRANSPORT.match(grant.client)):
        return
    said = params.get("clientInfo") if isinstance(params, dict) else None
    name = next((said[key] for key in ("title", "name") if isinstance(said.get(key), str) and said[key].strip()), "") if isinstance(said, dict) else ""
    name = "".join(char for char in name if char.isprintable()).strip()[:200]
    if not name:
        return
    try:
        with transaction.atomic(using=router.db_for_write(MCPConnection)):
            MCPConnection.objects.filter(pk=grant.id, client_name=grant.client).update(client_name=name)
    except DatabaseError as exc:  # a role that may not write the column: the program works all the same
        logger.warning("MCP: the name of a connected program was not kept (%s)", type(exc).__name__)


def find(connection_id: Any, profile: Any, user_pk: Any) -> Any:
    """The standing connection with this id, of this person and profile."""
    from .models import MCPConnection

    return MCPConnection.objects.filter(standing(), pk=_uuid(connection_id), user_id=user_pk, profile=profile.name).first()


def adopt(refresh_token: str, profile: Any, user: Any, client_name: str = "") -> Any:
    """A refresh token from before connections had rows gets one, the same one however often it is used. ``None`` once that was ended."""
    from .models import MCPConnection

    kg, sg = _generations(user)
    now = timezone.now()
    row, _ = MCPConnection.objects.get_or_create(
        origin=hashlib.sha256(refresh_token.encode()).hexdigest(),
        defaults={"user_id": user.pk, "profile": profile.name, "client_name": client_name[:200], "began_by": MCPConnection.BeganBy.EARLIER,
                  "started_at": now, "key_generation": kg, "session_generation": sg},
    )
    return find(row.pk, profile, user.pk)


def used(row: Any) -> None:
    now = timezone.now()
    if row.last_used_at is None or now - row.last_used_at >= USED_EVERY:
        type(row).objects.filter(pk=row.pk).update(last_used_at=now)


def end(row: Any) -> None:
    """Every token of it is refused from the next call on, also one that is being refreshed right now."""
    type(row).objects.filter(pk=row.pk, ended_at__isnull=True).update(ended_at=timezone.now())


def of_person(user: Any) -> Any:
    """What a person can still end: without the rows that a sign-out everywhere or a new key ended already."""
    from .models import MCPConnection

    kg, sg = _generations(user)
    return MCPConnection.objects.filter(standing(), user_id=user.pk, key_generation=kg, session_generation=sg)


def as_grant(row: Any) -> Grant:
    return Grant(str(row.pk), row.value, row.client_name, row.expires_at)


def lifetime(ttl: int, row: Any) -> float:
    """When a token of this connection ends: after its own time, and never after the connection."""
    end_at = time.time() + ttl
    return min(end_at, row.expires_at.timestamp()) if row is not None and row.expires_at else end_at


def _uuid(value: Any) -> Optional[UUID]:
    try:
        return UUID(str(value))
    except ValueError:
        return None
