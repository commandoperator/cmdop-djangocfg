"""What a proven first factor gives: tokens, a second-factor challenge, or the setup of a second factor.

The only place that makes sign-in tokens. Every way in (mail code, password, Google and other providers, the challenge, the
setup) ends here; a view that made its own once let people past a required second factor.
"""

from __future__ import annotations

import logging
import time
from typing import Any

from django_cfg.modules.base import BaseCfgModule

from ..models.sign_in_count import SignInStep
from .sign_in_totals import count, way_of

logger = logging.getLogger(__name__)


def must_set_up_second_factor(user) -> bool:
    """The project requires a second factor from this person now, and there is none."""
    from django_cfg.apps.system.totp.services import TOTPService

    from ..models.settings import TwoFactorSettings
    from .fixed_codes import fixed_code

    if fixed_code(user) is not None:  # several people share it; an authenticator of one would keep the others out
        return False
    return TwoFactorSettings.get_settings().user_must_have_2fa_now(user) and not TOTPService.has_active_device(user)


def issue_tokens(user, request, sender: type, *, by_authenticator: bool = False) -> dict[str, str]:
    """The pair for a finished sign-in, announced to the login alert and the activity log. ``by_authenticator``: a code of the
    person's app has just been checked in this very request, so nothing asks for the next one a moment later."""
    from ..signals import user_authenticated
    from ..tokens import SECOND_FACTOR_CLAIM, SessionRefreshToken

    refresh = SessionRefreshToken.for_user(user)
    if by_authenticator:
        refresh[SECOND_FACTOR_CLAIM] = int(time.time())
    pair = {"access": str(refresh.access_token), "refresh": str(refresh)}
    user_authenticated.send(sender=sender, user=user, request=request)
    count(SignInStep.SIGNED_IN, way_of(sender, user), request=request)
    return pair


def go_on(user, session_id: str | None) -> dict[str, str]:
    """A new pair for a session whose refresh token has just passed the checks of a renewal, a required second factor among
    them. No new sign-in: no login alert, and with the same session id the browser keeps what it has loaded."""
    from ..tokens import SESSION_ID_CLAIM, SessionRefreshToken

    refresh = SessionRefreshToken.for_user(user)
    if session_id:
        refresh[SESSION_ID_CLAIM] = session_id
    return {"access": str(refresh.access_token), "refresh": str(refresh)}


def sign_in(user, request, sender: type) -> dict[str, Any]:
    """The answer body all sign-in endpoints share, without ``user``. Tokens are null when a step is still missing."""
    from django_cfg.apps.system.totp.services import TOTPService, TwoFactorSessionService

    from .fixed_codes import fixed_code

    count(SignInStep.PROVED, way_of(sender, user), request=request)
    body: dict[str, Any] = {
        "requires_2fa": False, "session_id": None, "requires_2fa_setup": False, "setup_session_id": None,
        "refresh": None, "access": None, "should_prompt_2fa": False,
    }
    if BaseCfgModule().is_totp_enabled() and TOTPService.has_active_device(user):
        session = TwoFactorSessionService.create_session(user, request)
        logger.info("Sign-in of user %s needs the second factor", user.pk)
        return {**body, "requires_2fa": True, "session_id": str(session.id)}
    if must_set_up_second_factor(user):
        session = TwoFactorSessionService.create_setup_session(user, request)
        logger.info("Sign-in of user %s waits for the setup of a second factor", user.pk)
        return {**body, "requires_2fa_setup": True, "setup_session_id": str(session.id)}
    return {**body, **issue_tokens(user, request, sender), "should_prompt_2fa": user.should_prompt_2fa and fixed_code(user) is None}


__all__ = ["go_on", "issue_tokens", "must_set_up_second_factor", "sign_in"]
