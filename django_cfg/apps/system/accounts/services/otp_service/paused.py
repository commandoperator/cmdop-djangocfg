"""One letter to the owner of an address when the day's wrong codes are used up."""

from __future__ import annotations

import logging

from django.db import transaction

from django_cfg.core.utils.background import run_detached

from ..fixed_codes import fixed_code
from .delivery import _run_inline

logger = logging.getLogger(__name__)


def _send(email: str) -> None:
    from ...models import CustomUser
    from ...utils.notifications import AccountNotifications

    try:
        user = CustomUser.objects.by_email(email)
        # For operators: the person may call and say that no code works.
        logger.error(
            "Sign-in codes are paused for %s (%s): the wrong codes of the day are used up, maybe by a stranger. "
            "To help the person: manage.py otp_reset_throttle --email %s",
            email, f"user {user.pk}" if user else "no account", email,
        )
        if user is None or not user.is_active or fixed_code(user) is not None:
            return
        AccountNotifications.send_codes_paused(user)
    except Exception as exc:  # noqa: BLE001 - the pause holds without the letter
        logger.error("Notice about wrong sign-in codes was not sent (%s)", type(exc).__name__)


def tell_owner_codes_are_paused(email: str) -> None:
    """Off the request: neither the answer nor its timing may tell whether the address has an account."""

    def start() -> None:
        if _run_inline():
            _send(email)
        else:
            run_detached(_send, email, name="django-cfg-codes-paused")

    transaction.on_commit(start)
