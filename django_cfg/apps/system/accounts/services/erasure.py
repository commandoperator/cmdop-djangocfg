"""Erase the address of an account some days after its owner deleted it (``DjangoConfig.account_erase_after_days``, off by default).

Deleting an account (``CustomUser.soft_delete``) empties the profile at once and keeps the address, so that the deletion can be
undone. With the setting on, a daily job then makes it final: the address and the username become random, and the rows of this
framework that still name the person go. The user row stays, because payments, conversations and a project's own tables point at it.

Not touched, because it does not belong to the account: what a person typed into a form (Notion outbox, contact requests of the
chat). A project clears its own tables in a ``user_erased`` receiver; the signal comes inside the transaction, with the old address.
"""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timedelta

from django.apps import apps
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from ..utils.notification_policy import erase_after_days

logger = logging.getLogger(__name__)

#: Domain of an erased address. `.invalid` never resolves (RFC 2606), so no letter can go there.
ERASED_DOMAIN = "@deleted.invalid"


def due_accounts(days: int, now: datetime | None = None):
    from ..models import CustomUser

    cutoff = (now or timezone.now()) - timedelta(days=days)
    return CustomUser.objects.filter(deleted_at__isnull=False, deleted_at__lte=cutoff).exclude(email__endswith=ERASED_DOMAIN).order_by("deleted_at")


def erase_account(pk, *, days: int, now: datetime | None = None) -> bool:
    """Erase one account that is due. False when it is not (restored or erased meanwhile). All of it, or nothing."""
    from ..models import CustomUser, OTPSecret
    from ..signals import user_erased

    with transaction.atomic():
        user = due_accounts(days, now).select_for_update().filter(pk=pk).first()
        if user is None:
            return False
        email, token = user.email, uuid.uuid4().hex
        address = f"{token}{ERASED_DOMAIN}"
        # The same person may have signed up again with this address: only what is older than the deletion is this account's.
        mine = Q(user_id=user.pk) | Q(user_id__isnull=True, recipient__iexact=email, created_at__lte=user.deleted_at)
        if apps.is_installed("django_cfg.apps.system.mailer"):
            from django_cfg.apps.system.mailer.models import EmailLog

            EmailLog.objects.filter(mine).update(recipient=address, dedup_key="", subject="", error="", user_id=None)
        OTPSecret.objects.filter(email__iexact=email, created_at__lte=user.deleted_at).delete()
        user.oauth_connections.all().delete()
        user.activities.all().delete()
        if apps.is_installed("django_cfg.apps.system.totp"):
            user.two_factor_sessions.all().delete()
            user.totp_devices.all().delete()
            user.backup_codes.all().delete()
        if apps.is_installed("axes"):
            from axes.models import AccessAttempt, AccessFailureLog, AccessLog

            for log in (AccessAttempt, AccessFailureLog, AccessLog):
                log.objects.filter(username__iexact=email, attempt_time__lte=user.deleted_at).delete()
        _forget_admin_history(user)
        # update(), not save(): no notice about a "changed address" to anybody.
        CustomUser.objects.filter(pk=user.pk).update(
            email=address, email_key=address, username=f"deleted-{token}", password=f"!{token}",
            first_name="", last_name="", company="", phone="", position="", timezone="", language="",
        )
        user_erased.send(sender=CustomUser, user=CustomUser.objects.get(pk=user.pk), email=email)
    return True


def _forget_admin_history(user) -> None:
    """The admin's own log keeps the account's name as it was: its address."""
    if not apps.is_installed("django.contrib.admin"):
        return
    from django.contrib.admin.models import LogEntry
    from django.contrib.contenttypes.models import ContentType

    LogEntry.objects.filter(content_type=ContentType.objects.get_for_model(type(user)), object_id=str(user.pk)).update(object_repr=f"user {user.pk}")


def erase_deleted_accounts() -> dict:
    """The daily job. One account that fails does not hold up the others; it is tried again the next day."""
    days = erase_after_days()
    if days is None:
        return {"erased": 0, "failed": 0}
    erased = failed = 0
    for pk in list(due_accounts(days).values_list("pk", flat=True)):
        try:
            erased += erase_account(pk, days=days)
        except Exception:  # noqa: BLE001 - a receiver of one project table must not stop the rest
            failed += 1
            logger.exception("account erasure failed for user %s; tried again on the next run", pk)
    if erased or failed:
        logger.info("account erasure: erased=%d failed=%d", erased, failed)
    return {"erased": erased, "failed": failed}
