"""The Sign-ins tab in the admin dashboard: how many tried, how many got in, and why not."""

from __future__ import annotations

from datetime import timedelta
from typing import Any

from django.db import DatabaseError, transaction
from django.http import HttpRequest
from django.utils import timezone

from django_cfg.modules.django_dashboard.models import DashboardTab

from .models import SignInCount, SignInStep
from .services import sign_in_totals as totals

TAB_SLUG = "sign-ins"
WINDOWS = (7, 30, 90)
#: What one looks for first, then why the others did not get in.
COLUMNS = (
    (SignInStep.ACCOUNT_MADE, "New accounts", "Registrations"),
    (SignInStep.SIGNED_IN, "Signed in", "Got in, a second factor included"),
    (SignInStep.ASKED, "Asked", "A code requested, or a provider opened"),
    (SignInStep.WRONG, "Wrong code", "A wrong or old code, or a wrong password"),
    (SignInStep.REFUSED, "Refused", "Told to the person: an address that cannot be, too many requests"),
    (SignInStep.NOT_SENT, "No letter", "Not told to the person: no account, registration closed, the day's limit"),
    (SignInStep.LETTER_FAILED, "Letter failed", "The mail server did not take it"),
)
FIRST = 3  # of them stand above the table


def get_dashboard_tabs() -> list[DashboardTab]:
    """Nothing until the migrations have made the table."""
    try:
        with transaction.atomic():  # a savepoint: PostgreSQL fails the whole request after an error in it
            SignInCount.objects.exists()
    except DatabaseError:
        return []
    return [DashboardTab(
        slug=TAB_SLUG, title="Sign-ins", icon="login", template="accounts/sign_ins_tab.html",
        callback="django_cfg.apps.system.accounts.dashboard.tab_context",
    )]


def tab_context(request: HttpRequest) -> dict[str, Any]:
    asked = request.GET.get("days", "")
    days = int(asked) if asked.isdecimal() and int(asked) in WINDOWS else 30
    sites = list(SignInCount.objects.order_by("site").values_list("site", flat=True).distinct())
    site = request.GET.get("site") if request.GET.get("site") in sites else None
    apps = list(SignInCount.objects.order_by("app").values_list("app", flat=True).distinct())
    app = request.GET.get("app") if request.GET.get("app") in apps else None
    rows, visitors = totals.daily(days, site=site, app=app), _visitors(days, site)
    steps = [step.value for step, _, _ in COLUMNS]
    sums = [sum(row[step] for row in rows) for step in steps]
    labels = dict(SignInStep.choices)
    return {
        "days": days, "windows": WINDOWS, "sites": sites, "site": site,
        "apps": [{"key": key, "label": key or "not said"} for key in apps] if any(apps) else [], "app": app,
        "columns": [{"label": label, "help": text} for _, label, text in COLUMNS],
        "has_visitors": visitors is not None,
        "rows": [{"day": row["day"], "visitors": (visitors or {}).get(row["day"], 0), "cells": [row[step] for step in steps]} for row in rows],
        "sums": {"visitors": sum((visitors or {}).values()), "cells": sums},
        "first": [{"label": label, "help": text, "n": n} for (_, label, text), n in zip(COLUMNS[:FIRST], sums, strict=False)],
        "reasons": [{**row, "step": labels.get(row["step"], row["step"])} for row in totals.reasons(days, site=site, app=app)],
    }


def _visitors(days: int, site_key: str | None) -> dict[Any, int] | None:
    """People by UTC day where cfg_analytics is on; None where it is not. Each counts once on each day, and only who touched the page:
    robots in a real browser are recorded as visitors too, and one wave of them would make every sign-in rate look like a fault."""
    from django_cfg.modules.base import BaseCfgModule

    if not BaseCfgModule().is_analytics_enabled():
        return None
    from datetime import timezone as utc
    from urllib.parse import urlsplit

    from django.db.models import Count
    from django.db.models.functions import TruncDate

    from django_cfg.apps.tools.analytics.models import AnalyticsEvent
    from django_cfg.core.site import site_for

    since = timezone.now().astimezone(utc.utc).replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=days - 1)
    events = AnalyticsEvent.objects.filter(ts__gte=since, event_name="pageview", session__interacted=True)
    if site_key:
        events = events.filter(site__domain__in=[urlsplit(origin).hostname for origin in site_for(key=site_key).origins])
    try:
        with transaction.atomic():
            found = events.annotate(day=TruncDate("ts", tzinfo=utc.utc)).order_by().values("day").annotate(n=Count("visitor_id", distinct=True))
            return {row["day"]: row["n"] for row in found}
    except DatabaseError:
        return None
