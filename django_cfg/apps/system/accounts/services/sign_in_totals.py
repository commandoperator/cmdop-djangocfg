"""Count the ways into an account by day, without any person.

A refusal used to leave a log line that went with the next release, so "nobody comes" looked the same as "it is broken".

Counting never touches the request: the numbers gather in the process, and a thread with a connection of its own writes them together
about two seconds after the first. So no row is locked inside the request's transaction, a refused request is counted although it
is rolled back, and a flood is one write for each key. Whatever fails here is logged and never reaches the person.
"""

from __future__ import annotations

import logging
import threading
import time
from collections import Counter
from datetime import date, timedelta
from typing import Any, NamedTuple

from django.db import IntegrityError, router, transaction
from django.db.models import F, Sum
from django.utils import timezone
from django.utils.module_loading import import_string

from django_cfg.core.utils.background import in_rq_job, run_detached

from ..models.sign_in_count import SignInCount, SignInStep

logger = logging.getLogger(__name__)

WRITE_AFTER_S = 2.0
KEEP_DAYS = 400
SECOND_FACTOR = "second_factor"
#: Accounts of `test_accounts`. Several people and many robots share such a code, and one good sign-in of theirs would hide that nobody else
#: gets in, so they are never in the sums. Nor are they left out: tries on a code that does not change have to be seen somewhere.
FIXED_CODE = "fixed_code"
#: How many must have asked before silence means something.
ENOUGH = 3

_WRONG = frozenset({"invalid_otp", "otp_locked", "invalid_credentials", "locked_out"})
_REASONS = _WRONG | {
    "invalid_identifier", "cooldown", "hourly_limit", "daily_limit", "rate_limited", "user_creation_failed", "internal_error",
    "no_account", "registration_closed", "site_limit", "invalid", "server_error", "unavailable",
}


class _Key(NamedTuple):
    day: date
    site: str
    app: str
    way: str
    step: str
    reason: str


_lock = threading.Lock()
_pending: Counter[_Key] = Counter()
_writer_waits = False


def _known(reason: str) -> str:
    """Only words of ours reach the table: a stranger cannot fill it."""
    from .oauth.base import OAuthErrorCode

    if not reason or reason in _REASONS or reason in OAuthErrorCode._value2member_map_:
        return reason
    return "other"


def _app(request: Any) -> str:
    """The word that the project has for the calling app: "" when it did not say, "other" for a word that the settings do not name."""
    from .registration import registration_config

    config = registration_config()
    if request is None or not config.app_of:
        return ""
    said = import_string(config.app_of)(request)
    return "" if not said else said if said in config.apps else "other"


def count(step: SignInStep, way: str, *, request: Any = None, site: str | None = None, reason: str = "") -> None:
    """One more of ``step``. Never raises and never waits for the database."""
    global _writer_waits
    try:
        if site is None:
            from django_cfg.core.site import site_for

            site = site_for(request).key
        key = _Key(timezone.now().date(), site[:64], _app(request), way[:32], SignInStep(step).value, _known(reason))
        with _lock:
            _pending[key] += 1
            start, _writer_waits = not _writer_waits, True
        if start:
            try:
                if _inline():
                    write_pending()
                else:
                    run_detached(_write_soon, name="cfg-sign-in-totals")
            except BaseException:
                # Nobody writes now. Left as it was, every later count would wait for this writer for as long as the process lives.
                with _lock:
                    _writer_waits = False
                raise
    except Exception:  # noqa: BLE001 - a number is never worth a sign-in
        logger.warning("A sign-in could not be counted", exc_info=True)


def _inline() -> bool:
    from .otp_service.delivery import _run_inline

    return _run_inline()


def _write_soon() -> None:
    if not in_rq_job():
        time.sleep(WRITE_AFTER_S)
    write_pending()


def write_pending() -> None:
    """Write what this process has counted so far. Never raises."""
    global _writer_waits
    with _lock:
        taken = dict(_pending)
        _pending.clear()
        _writer_waits = False
    try:
        for key, number in taken.items():
            _write(key, number)
    except Exception as exc:  # noqa: BLE001
        logger.warning("Sign-in totals were not written (%s): %d lost", type(exc).__name__, sum(taken.values()))


def _write(key: _Key, number: int) -> None:
    using, now = router.db_for_write(SignInCount), timezone.now()
    rows = SignInCount.objects.using(using)

    def add() -> int:
        with transaction.atomic(using=using):
            return rows.filter(**key._asdict()).update(count=F("count") + number, last_seen=now)

    if add():
        return
    try:
        with transaction.atomic(using=using):
            rows.create(**key._asdict(), count=number, last_seen=now)
    except IntegrityError:  # another process made the row a moment ago
        add()


def _shares_a_code(request: Any) -> bool:
    """The address of an account with a fixed code, such as a store's reviewer. Asked of the settings, not of the database."""
    from django_cfg.core.state import get_current_config

    settings = getattr(get_current_config(), "test_accounts", None)
    data = getattr(request, "data", None)
    typed = (data.get("identifier") or data.get("email")) if settings and hasattr(data, "get") else None
    return isinstance(typed, str) and settings.code_for(typed.strip().lower()) is not None


def count_answer(view: Any, request: Any, response: Any) -> None:
    """Read the step out of the answer that a sign-in view gives. ``view.counts_as`` is the step of a good answer, if it is one."""
    way, status = FIXED_CODE if _shares_a_code(request) else view.sign_in_way, response.status_code
    if status < 400:
        if view.counts_as:
            count(view.counts_as, way, request=request)
        return
    if status == 404:  # this way in is switched off here
        return
    data = response.data if isinstance(getattr(response, "data", None), dict) else {}
    reason = data.get("error_code") or data.get("error")
    if not isinstance(reason, str) or _known(reason) == "other":
        reason = "rate_limited" if status == 429 else "unavailable" if status == 503 else "server_error" if status >= 500 else "invalid"
    count(SignInStep.WRONG if reason in _WRONG else SignInStep.REFUSED, way, request=request, reason=reason)


class CountsSignIns:
    """For a sign-in view: its answers are counted. Put it before the DRF class."""

    sign_in_way = ""
    counts_as: SignInStep | None = None

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        if self.sign_in_way:
            try:
                count_answer(self, request, response)
            except Exception:  # noqa: BLE001
                logger.warning("A sign-in could not be counted", exc_info=True)
        return response


def way_of(sender: type, user: Any = None) -> str:
    """The way in that a view class stands for; a view of the second factor has none of its own."""
    from .fixed_codes import fixed_code

    if user is not None and fixed_code(user) is not None:
        return FIXED_CODE
    way = getattr(sender, "sign_in_way", "")
    if isinstance(way, property):  # a view for each provider
        way = getattr(sender, "provider_id", "")
    return way or SECOND_FACTOR


# ── reading ──────────────────────────────────────────────────────────────


def daily(days: int = 30, *, site: str | None = None, way: str | None = None, app: str | None = None) -> list[dict[str, Any]]:
    """A row for each of the last ``days`` (UTC), today first, a quiet day too: ``{"day": ..., "asked": 4, "signed_in": 3, ...}``.
    Without the accounts that share a fixed code; ``way="fixed_code"`` gives them alone."""
    today = timezone.now().date()
    rows = _since(today - timedelta(days=days - 1), site=site, way=way, app=app)
    if way is None:
        rows = rows.exclude(way=FIXED_CODE)
    found: dict[date, dict[str, int]] = {}
    for row in rows.values("day", "step").annotate(n=Sum("count")).order_by():
        found.setdefault(row["day"], {})[row["step"]] = row["n"]
    steps = SignInStep.values
    return [{"day": day, **{step: found.get(day, {}).get(step, 0) for step in steps}} for day in (today - timedelta(days=n) for n in range(days))]


def reasons(days: int = 30, *, site: str | None = None, way: str | None = None, app: str | None = None) -> list[dict[str, Any]]:
    """Why people were not let in, the most common first: ``step``, ``way``, ``reason``, ``n``."""
    rows = _since(timezone.now().date() - timedelta(days=days - 1), site=site, way=way, app=app).exclude(reason="")
    return list(rows.values("step", "way", "reason").annotate(n=Sum("count")).order_by("-n", "step", "way", "reason"))


def _since(day: date, **only: str | None):
    return SignInCount.objects.filter(day__gte=day, **{name: value for name, value in only.items() if value is not None})


# ── the daily look ───────────────────────────────────────────────────────


def silences(days: int) -> list[tuple[str, str]]:
    """Sites where, in ``days`` whole days, people tried on two of them at least and nobody got through: ``(key, sentence)``.

    One minute of one day proves nothing: a check after a release opens every provider and leaves, and where a session lasts a year,
    days without a sign-in are normal."""
    today = timezone.now().date()
    rows = SignInCount.objects.filter(day__gte=today - timedelta(days=days), day__lt=today)
    rows = rows.exclude(way=FIXED_CODE).exclude(step=SignInStep.REFUSED, reason__in=("invalid", "invalid_identifier"))  # typed nonsense is nobody at the door
    totals: dict[str, Counter[str]] = {}
    on_days: dict[tuple[str, str], set[date]] = {}
    for row in rows.values("site", "step", "day").annotate(n=Sum("count")).order_by():
        totals.setdefault(row["site"], Counter())[row["step"]] += row["n"]
        what = "tried" if row["step"] in (SignInStep.ASKED, SignInStep.REFUSED, SignInStep.WRONG) else row["step"]
        on_days.setdefault((row["site"], what), set()).add(row["day"])
    enough_days = min(2, days)
    out = []
    for site, n in sorted(totals.items()):
        tried = n[SignInStep.ASKED] + n[SignInStep.REFUSED] + n[SignInStep.WRONG]
        tried_on, new_on = len(on_days.get((site, "tried"), ())), len(on_days.get((site, SignInStep.NEW_ADDRESS), ()))
        if tried >= ENOUGH and tried_on >= enough_days and not n[SignInStep.SIGNED_IN]:
            out.append((f"{site}:signed_in", f"Site {site}: nobody signed in for {days} days, and people tried {tried} times on {tried_on} of them. See Sign-ins on the admin dashboard."))
        elif n[SignInStep.NEW_ADDRESS] >= ENOUGH and new_on >= enough_days and not n[SignInStep.ACCOUNT_MADE]:
            out.append((f"{site}:account_made", f"Site {site}: no new account for {days} days, and {n[SignInStep.NEW_ADDRESS]} codes went to new addresses. Do the letters arrive?"))
    return out


def look_at_totals() -> dict[str, int]:
    """Daily: tell the admins that people try and nobody gets in, again after a week while it lasts; forget what is older than ``KEEP_DAYS``."""
    from django.core.cache import cache

    from django_cfg.modules.django_email.utils import send_admin_notification

    from .registration import registration_config

    told, days = 0, registration_config().silent_after_days
    if days is not None:
        found = dict(silences(days))
        for site_step, sentence in found.items():
            if cache.add(f"cfg_accounts:silence:{site_step}", 1, 86400 * 7):
                logger.error("%s", sentence)
                send_admin_notification("Nobody gets in" if site_step.endswith(":signed_in") else "No new accounts", sentence)
                told += 1
        # A silence that has ended may be told again when it comes back.
        sites = set(SignInCount.objects.order_by().values_list("site", flat=True).distinct())
        cache.delete_many([f"cfg_accounts:silence:{site}:{step}" for site in sites for step in ("signed_in", "account_made") if f"{site}:{step}" not in found])
    deleted, _ = SignInCount.objects.filter(day__lt=timezone.now().date() - timedelta(days=KEEP_DAYS)).delete()
    return {"told": told, "deleted": deleted}


__all__ = ["CountsSignIns", "count", "daily", "look_at_totals", "reasons", "silences", "way_of", "write_pending"]
