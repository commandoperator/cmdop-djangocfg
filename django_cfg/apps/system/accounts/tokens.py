"""A stable, non-authoritative identity of one interactive token admission."""
from uuid import uuid4

from django.core.exceptions import ImproperlyConfigured
from rest_framework_simplejwt.settings import api_settings
from rest_framework_simplejwt.tokens import RefreshToken

SESSION_ID_CLAIM = "cfg_session_id"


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
