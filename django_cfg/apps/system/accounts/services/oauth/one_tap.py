"""Single-use Google One Tap attempts, independent of redirect callback state."""

from __future__ import annotations

import hashlib
import json
import secrets
from dataclasses import dataclass
from datetime import timedelta

from django.utils import timezone

from ...models.oauth import OAuthState
from .base import OAuthError, OAuthErrorCode, OAuthProvider, TokenSet
from .registry import get_provider
from .service import PURGE_BATCH, LoginResult, OAuthService

TTL_SECONDS = 300


def _provider() -> OAuthProvider:
    provider = get_provider("google")
    if provider is None or not provider.is_enabled() or not provider.config().one_tap_enabled:
        raise OAuthError(OAuthErrorCode.OAUTH_DISABLED)
    return provider


@dataclass(frozen=True)
class Challenge:
    attempt_id: str
    client_id: str
    nonce: str
    expires_in: int = TTL_SECONDS


@dataclass(frozen=True, repr=False)
class OneTapContext:
    """Trusted request context. The binding comes from an HttpOnly cookie, never JSON."""

    browser_binding: str
    origin: str
    tenant: str

    def _state(self, attempt_id: str, client_id: str) -> str:
        if not (self.browser_binding and self.origin and self.tenant and attempt_id and client_id):
            raise OAuthError(OAuthErrorCode.INVALID_STATE)
        parts = [attempt_id, client_id, self.browser_binding, self.origin, self.tenant]
        # Reserve a prefix outside the redirect flow's URL-safe random alphabet.
        return "ot:" + hashlib.sha256(json.dumps(parts).encode()).hexdigest()[:61]

    def start(self) -> Challenge:
        provider = _provider()
        challenge = Challenge(secrets.token_urlsafe(32), provider.config().client_id, secrets.token_urlsafe(24))
        state = self._state(challenge.attempt_id, challenge.client_id)
        OAuthService.purge_expired(limit=PURGE_BATCH)
        OAuthState.objects.create(
            state=state, provider=provider.id, nonce=challenge.nonce, redirect_uri="",
            expires_at=timezone.now() + timedelta(seconds=challenge.expires_in),
        )
        return challenge

    def exchange(self, *, attempt_id: str, credential: str) -> LoginResult:
        provider = _provider()
        state = self._state(attempt_id, provider.config().client_id)
        row = OAuthService.consume_state(state, provider.id)
        identity = provider.fetch_identity(TokenSet(id_token=credential), nonce=row.nonce)
        return OAuthService._finish_identity(provider, identity, None, source_url="")
