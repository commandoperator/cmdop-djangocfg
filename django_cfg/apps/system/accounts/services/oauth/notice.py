"""The letter about a sign-in that was connected from inside: a new door to the account, so its owner hears of it by mail."""

from __future__ import annotations

import logging

from django.db import transaction

from django_cfg.core.utils.background import run_detached

from ..otp_service.paused import _run_inline

logger = logging.getLogger(__name__)


def _send(user, provider_name: str, account: str, site) -> None:
    from ...utils.notifications import AccountNotifications

    try:
        AccountNotifications.send_sign_in_connected(user, provider_name, account, site=site)
    except Exception as exc:  # noqa: BLE001 - the connection holds without the letter
        logger.error("Notice about a connected sign-in was not sent to user %s (%s)", user.pk, type(exc).__name__)


def tell_owner_of_connection(user, provider_name: str, account: str = "", site=None) -> None:
    """After the commit, off the request. ``site``: a site key, read from the request by the caller."""

    def start() -> None:
        if _run_inline():
            _send(user, provider_name, account, site)
        else:
            run_detached(_send, user, provider_name, account, site, name="django-cfg-sign-in-connected")

    transaction.on_commit(start)
