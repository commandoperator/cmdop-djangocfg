"""Visitor tokens: who an anonymous chat visitor is, without an account. Signed, expiring, revocable, never stored.

    tokens = VisitorTokens(max_age_s=7 * 86400)
    token = tokens.issue()                       # POST visitor/: the widget keeps it (sessionStorage) and sends `X-Visitor-Token`
    key = tokens.verify(request_token)           # -> visitor_key(token) or None (bad signature, expired, revoked)
    tokens.revoke(key)                           # after a claim: the token never works again

The token is `django.core.signing` over a random value, so a forged or edited one fails `verify`. Rows hold only
`visitor_key(token)` (an HMAC). A revoked key is remembered in Django's cache for the token's lifetime, so workers must share
one cache, as they already do for cancel signals. A cookie alone never identifies a visitor for a send: the API reads the
header (a project's lesson: a cross-site form cannot spend the budget); the HttpOnly cookie only lets `POST visitor/` hand the same
token back to a reloaded page.
"""

from __future__ import annotations

import secrets
from dataclasses import dataclass

from django.core import signing
from django.core.cache import cache

from django_cfg.modules.django_llm.agent.chat.actor import visitor_key

HEADER = "X-Visitor-Token"
META_HEADER = "HTTP_X_VISITOR_TOKEN"
COOKIE = "cfg_chat_visitor"
SALT = "django_cfg.chat.visitor.token"
_REVOKED = "cfg_chat:visitor:revoked:{key}"
_ISSUED = "cfg_chat:visitor:issued:{ip}"
_MAX_TOKEN_CHARS = 200


@dataclass(frozen=True)
class VisitorTokens:
    max_age_s: int = 7 * 86400  # how long a token works
    issue_per_hour: int = 20  # new tokens per IP per hour (a fresh token must not buy a fresh quota)

    def issue(self) -> str:
        return signing.dumps(secrets.token_urlsafe(24), salt=SALT, compress=False)

    def verify(self, token: str | None) -> str | None:
        """`visitor_key(token)` for a live token, else None. Never raises."""
        if not token or len(token) > _MAX_TOKEN_CHARS:
            return None
        try:
            signing.loads(token, salt=SALT, max_age=self.max_age_s)
        except signing.BadSignature:  # SignatureExpired is a BadSignature
            return None
        key = visitor_key(token)
        return None if cache.get(_REVOKED.format(key=key)) else key

    def revoke(self, key: str) -> None:
        cache.set(_REVOKED.format(key=key), 1, timeout=self.max_age_s)

    def may_issue(self, ip_key: str) -> bool:
        """Count one issuance for this IP hash; False once the hour's allowance is used, and False without an IP hash."""
        if not ip_key:
            return False
        slot = _ISSUED.format(ip=ip_key)
        cache.add(slot, 0, timeout=3600)
        try:
            used = cache.incr(slot)
        except ValueError:  # the slot expired between add and incr
            cache.set(slot, 1, timeout=3600)
            used = 1
        return used <= self.issue_per_hour


def token_of(request) -> str:
    """The visitor token a request carries in the header, or ""."""
    meta = getattr(getattr(request, "_request", request), "META", {})
    return str(meta.get(META_HEADER, "") or "").strip()


def cookie_token_of(request) -> str:
    cookies = getattr(getattr(request, "_request", request), "COOKIES", {})
    return str(cookies.get(COOKIE, "") or "")
