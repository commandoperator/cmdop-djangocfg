"""A stable, non-authoritative identity of one interactive token admission."""
import time
from typing import Any
from uuid import uuid4

from django.core.exceptions import ImproperlyConfigured
from rest_framework_simplejwt.settings import api_settings
from rest_framework_simplejwt.tokens import RefreshToken, Token

SESSION_ID_CLAIM = "cfg_session_id"
# When this sign-in was confirmed with a code of the authenticator, in seconds. A renewal keeps the moment, it never makes it later.
SECOND_FACTOR_CLAIM = "cfg_second_factor_at"
SECOND_FACTOR_FRESH_SECONDS = 10 * 60


def second_factor_is_fresh(auth: Any) -> bool:
    """``auth``: ``request.auth``. True for a session whose own sign-in had a code of the authenticator in the last ten minutes."""
    at = auth.get(SECOND_FACTOR_CLAIM) if isinstance(auth, Token) else None
    return type(at) is int and 0 <= int(time.time()) - at <= SECOND_FACTOR_FRESH_SECONDS


class SessionRefreshToken(RefreshToken):
    """New sign-ins carry a lifetime ID; stock refresh preserves it.

    This is a cache-coherence hint, not a session credential or an
    authorization decision. Do not infer server-side revocation from it.
    """

    def __init__(self, token=None, verify=True):
        super().__init__(token, verify=verify)
        if token is None:
            reserved = {
                api_settings.USER_ID_CLAIM,
                api_settings.JTI_CLAIM,
                api_settings.TOKEN_TYPE_CLAIM,
            }
            if api_settings.CHECK_REVOKE_TOKEN:
                reserved.add(api_settings.REVOKE_TOKEN_CLAIM)
            if SESSION_ID_CLAIM in reserved:
                raise ImproperlyConfigured("cfg_session_id is a reserved interactive JWT claim")
            # Initialize before for_user creates the OutstandingToken row.
            # RefreshToken.access_token and stock rotation preserve this claim.
            self[SESSION_ID_CLAIM] = uuid4().hex
