"""The shared tail of every OAuth login: 2FA hand-off, token issue, signals."""

from __future__ import annotations

from typing import Any

from ...models.sign_in_count import SignInStep
from ..sign_in import sign_in
from ..sign_in_totals import count, way_of
from ..verification import mark_user_verified
from ..welcome import persist_user_language
from .service import LoginResult


def finalize_login(request, result: LoginResult, *, sender: type) -> dict[str, Any]:
    """Turn a ``LoginResult`` into the ``OAuthTokenResponse`` body.

    When a second factor is still to be given or set up, no token is issued:
    the body carries the session id for that step instead.
    """
    user = result.user
    if result.user_created:
        count(SignInStep.ACCOUNT_MADE, way_of(sender), request=request)

    body = {
        **sign_in(user, request, sender),
        "user": None,
        "is_new_user": result.user_created,
        "is_new_connection": result.connection_created,
    }
    if body["requires_2fa"]:
        return body

    # Persist the browser's language before announcing verification: the welcome
    # email receiver reads ``user.language``, and there is no OTP request on this
    # path to carry it.
    persist_user_language(user, request.META.get("HTTP_ACCEPT_LANGUAGE", "") or "")

    # Announce a proven email the way the OTP path does (the extension point
    # products use to enroll a newsletter). Only a real, provider-verified
    # address proves anything: a placeholder address does not.
    if result.email_verified:
        mark_user_verified(user)

    if body["access"]:
        body["user"] = {
            "id": user.pk,
            "email": user.email,
            "username": user.username,
            "first_name": user.first_name,
            "last_name": user.last_name,
        }
    return body
