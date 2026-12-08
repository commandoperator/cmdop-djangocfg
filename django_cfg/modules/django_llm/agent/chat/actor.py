"""`ChatActor`: who is talking to the chat, derived on the server. One contract for every service and API path.

A signed-in user, or an anonymous visitor known only by an HMAC of their visitor token. A user passed where an actor is expected
is wrapped with `ChatActor.of(user)`, so hosts that pass `request.user` keep working. An actor that is neither (an anonymous user
with no visitor token) matches nothing: no thread, no message, no quota row.

    actor = ChatActor.of(request.user, site=site_key(request))
    actor = ChatActor.for_visitor(token, site=site_key(request), ip=client_ip)

The site is fixed when the request arrives; a tool reads `KindScope.site` (or the deps built from it), never a value the client or
the model sent. `ip_key` is a salted hash for cache counters only and is never stored on a row.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal

from django.utils.crypto import salted_hmac

VISITOR_SALT = "django_cfg.chat.visitor"
IP_SALT = "django_cfg.chat.ip"
VISITOR_KEY_LENGTH = 64  # sha256 hex: the `visitor` column width


def visitor_key(token: str) -> str:
    """The stored identity of a visitor token: an HMAC under `SECRET_KEY`, never the token itself."""
    return salted_hmac(VISITOR_SALT, token, algorithm="sha256").hexdigest()


def ip_key(ip: str) -> str:
    """A salted hash of a client IP, for per-IP cache counters only."""
    return salted_hmac(IP_SALT, ip, algorithm="sha256").hexdigest()[:32]


@dataclass(frozen=True)
class ChatActor:
    user: Any = None  # a signed-in user (authenticated, saved), or None
    visitor: str = ""  # `visitor_key(token)` for an anonymous visitor, else ""
    site: str = ""  # `core.site.site_key(request)`; "" outside a request
    ip_key: str = ""  # `ip_key(ip)`; cache counters only

    def __post_init__(self) -> None:
        if self.user is not None and self.visitor:
            raise ValueError("a chat actor is a user or a visitor, not both")

    @classmethod
    def of(cls, who: Any, *, site: str = "", ip: str | None = None) -> "ChatActor":
        """`who` as an actor: an actor is returned as it is; a user becomes a user actor (an anonymous or unsaved one: nobody)."""
        if isinstance(who, ChatActor):
            return who
        signed_in = who is not None and getattr(who, "is_authenticated", True) and getattr(who, "pk", None) is not None
        return cls(user=who if signed_in else None, site=site, ip_key=ip_key(ip) if ip else "")

    @classmethod
    def for_visitor(cls, token: str, *, site: str = "", ip: str | None = None) -> "ChatActor":
        if not token:
            raise ValueError("a visitor needs a token")
        return cls(visitor=visitor_key(token), site=site, ip_key=ip_key(ip) if ip else "")

    @property
    def kind(self) -> Literal["user", "visitor", "nobody"]:
        if self.user is not None:
            return "user"
        return "visitor" if self.visitor else "nobody"

    @property
    def is_user(self) -> bool:
        return self.user is not None

    @property
    def is_visitor(self) -> bool:
        return self.user is None and bool(self.visitor)

    @property
    def label(self) -> str:
        """A short, log-safe id: `user:<pk>`, `visitor:<12 hex>` or `nobody`. Never the token."""
        if self.user is not None:
            return f"user:{self.user.pk}"
        return f"visitor:{self.visitor[:12]}" if self.visitor else "nobody"


def supports_visitors(thread_model: Any) -> bool:
    """True when the host's thread table can hold a visitor's thread (a nullable `owner` and a `visitor` column)."""
    try:
        thread_model._meta.get_field("visitor")
        return bool(thread_model._meta.get_field("owner").null)
    except Exception:  # noqa: BLE001 - FieldDoesNotExist: a user-only table
        return False


def is_user_object(who: Any) -> bool:
    from django.contrib.auth.base_user import AbstractBaseUser
    from django.contrib.auth.models import AnonymousUser

    return isinstance(who, (AbstractBaseUser, AnonymousUser))


def as_actor(who: Any) -> "ChatActor | None":
    """`who` as a `ChatActor` when it is one or a Django user (anonymous included); None for a host-defined actor (a room, a
    host's own visitor object, None with `fields=`), which the library passes through to the host's hooks untouched."""
    if isinstance(who, ChatActor):
        return who
    return ChatActor.of(who) if is_user_object(who) else None


def hook_actor(who: Any) -> Any:
    """What a host hook (`resolve_thread`, `check_quota`, `MonetaryPolicy.request`) receives: the user for a user actor (as
    before), the `ChatActor` for a visitor, and a host-defined actor as it was passed."""
    actor = as_actor(who)
    if actor is None:
        return who
    return actor.user if actor.is_user else actor


def legacy_pk(who: Any) -> Any:
    """The owner id a host-defined actor stands for, or None (then it owns nothing: never `owner IS NULL`)."""
    return getattr(who, "pk", None)


def request_actor(request: Any, *, visitors: Any = None, ip_of: Any = None, site: str = "") -> ChatActor:
    """The actor of an API request: the signed-in user; else, when the mount takes visitors, the visitor whose live token is in
    the `X-Visitor-Token` header (never the cookie alone); else nobody. `ip_of(request)` gives the client address for the per-IP
    counters (the library does not guess it from headers)."""
    user = getattr(request, "user", None)
    ip = ip_of(request) if ip_of is not None else ""
    if user is not None and getattr(user, "is_authenticated", False):
        return ChatActor.of(user, site=site, ip=ip or None)
    if visitors is not None:
        from django_cfg.modules.django_llm.agent.chat.visitors import token_of

        key = visitors.verify(token_of(request))
        if key:
            return ChatActor(visitor=key, site=site, ip_key=ip_key(ip) if ip else "")
    return ChatActor(site=site, ip_key=ip_key(ip) if ip else "")
