"""Ending every session of one person."""

from __future__ import annotations

import logging

from django.conf import settings
from django.utils import timezone

logger = logging.getLogger(__name__)


def end_all_sessions(user):
    """Nothing the person signed in with before now works any more; returns the cutoff. Call it in a transaction that holds
    the account row. API keys stay. The caller sends ``user_sessions_revoked`` once it is done."""
    from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken

    live = OutstandingToken.objects.filter(user=user, expires_at__gt=timezone.now(), blacklistedtoken__isnull=True)
    BlacklistedToken.objects.bulk_create([BlacklistedToken(token=token) for token in live], ignore_conflicts=True)
    cutoff = timezone.now()
    # `update`, not `save`: a save sends the signal at once, and the sockets of the device that stays would come back too early.
    type(user).objects.filter(pk=user.pk).update(tokens_valid_after=cutoff)
    _drop_pending_challenges(user)
    if user.is_staff:
        _end_admin_sessions(user)
    return cutoff


def _drop_pending_challenges(user) -> None:
    """Somebody who gave the first factor before may be at the page that asks for the second."""
    from django.apps import apps

    if not apps.is_installed("django_cfg.apps.system.totp"):
        return
    from django_cfg.apps.system.totp.models import SessionStatus, TwoFactorSession

    TwoFactorSession.objects.filter(user=user, status=SessionStatus.PENDING).update(status=SessionStatus.EXPIRED)


def _end_admin_sessions(user) -> None:
    """Django sessions are not keyed by person, so they are read one by one; only staff can have one in the admin."""
    if settings.SESSION_ENGINE not in ("django.contrib.sessions.backends.db", "django.contrib.sessions.backends.cached_db"):
        logger.warning("Admin sessions of user %s are not ended: %s cannot be searched", user.pk, settings.SESSION_ENGINE)
        return
    from importlib import import_module

    from django.contrib.auth import SESSION_KEY
    from django.contrib.sessions.models import Session

    store = import_module(settings.SESSION_ENGINE).SessionStore
    for session in Session.objects.filter(expire_date__gt=timezone.now()).iterator():
        if session.get_decoded().get(SESSION_KEY) == str(user.pk):
            store(session.session_key).delete()  # also from the cache of `cached_db`
