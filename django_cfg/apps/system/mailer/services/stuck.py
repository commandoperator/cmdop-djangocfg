"""Letters that were written down and never sent.

A healthy letter leaves ``queued`` within seconds. One that stays there was lost with its process: no error, no
``failed``. Counts only, never an address; nothing is sent again (a receipt a month late confuses people).
"""

from __future__ import annotations

import logging
from datetime import timedelta

from django.apps import apps
from django.core.cache import cache
from django.db.models import Count, Max
from django.db.models.functions import TruncMonth
from django.utils import timezone

logger = logging.getLogger("django_cfg.email.stuck")

STUCK_AFTER = timedelta(minutes=10)
#: The alert speaks of what is going on now; older losses are for ``manage.py mail_stuck``.
RECENT = timedelta(hours=24)
_REPORTED = "django_cfg:mail_stuck:reported"


def stuck_letters(since: timedelta | None = None):
    """``EmailLog`` rows still queued after ``STUCK_AFTER``."""
    from ..models import EmailLog

    now = timezone.now()
    rows = EmailLog.objects.filter(status=EmailLog.Status.QUEUED, created_at__lt=now - STUCK_AFTER)
    return rows if since is None else rows.filter(created_at__gte=now - since)


def by_type(rows) -> list[tuple[str, int]]:
    counted = rows.order_by().values("key").annotate(n=Count("pk")).order_by("-n", "key")
    return [(row["key"] or "(no type)", row["n"]) for row in counted]


def by_month(rows) -> list[tuple[str, str, int]]:
    counted = rows.order_by().annotate(month=TruncMonth("created_at")).values("month", "key").annotate(n=Count("pk")).order_by("month", "key")
    return [(f"{row['month']:%Y-%m}", row["key"] or "(no type)", row["n"]) for row in counted]


def report_stuck() -> int:
    """Tell people once about letters that got stuck in the last day; again only when newer ones do. Returns how many are new."""
    if not apps.is_installed("django_cfg.apps.system.mailer"):
        return 0
    fresh = stuck_letters(RECENT).filter(pk__gt=cache.get(_REPORTED) or 0)
    newest = fresh.aggregate(newest=Max("pk"))["newest"]
    if newest is None:
        return 0
    types = by_type(fresh)
    count = sum(n for _key, n in types)
    lines = "\n".join(f"{key}: {n}" for key, n in types)
    logger.error("%s letter(s) were never sent: still queued after %d minutes (%s)", count, STUCK_AFTER.seconds // 60, lines.replace("\n", ", "))

    from django_cfg.modules.django_rq.health.schedule_success import alert_routes, tell

    if tell(f"{count} letter(s) were never sent", f"{lines}\n\nTheir process ended before the mail server answered. Counts per month: manage.py mail_stuck") or not alert_routes():
        cache.set(_REPORTED, newest, 7 * 86400)
    return count
