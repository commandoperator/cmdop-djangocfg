"""What sign-in does while the cache (Redis) does not answer.

The limits against guessing a code live in the cache. Without them nobody may try codes: the code and password steps
answer 503 `sign_in_unavailable`. A provider sign-in has nothing to guess, so its rate limit steps aside.
"""

from __future__ import annotations

import logging
import tempfile
import time
from functools import wraps
from pathlib import Path

from django_ratelimit.core import is_ratelimited
from rest_framework.response import Response

logger = logging.getLogger(__name__)

RETRY_AFTER_SECONDS = 60
ALERT_EVERY_SECONDS = 30 * 60


def is_cache_outage(exc: BaseException) -> bool:
    from redis.exceptions import RedisError

    try:
        from django_redis.exceptions import ConnectionInterrupted
    except ImportError:  # another cache backend
        return isinstance(exc, RedisError)
    return isinstance(exc, (RedisError, ConnectionInterrupted))


def _first_report() -> bool:
    """True once in half an hour for all processes of this machine. The cache cannot count this: it is what is down."""
    mark = Path(tempfile.gettempdir()) / "django-cfg-cache-outage"
    try:
        if mark.exists() and time.time() - mark.stat().st_mtime < ALERT_EVERY_SECONDS:
            return False
        mark.touch()
    except OSError:
        pass
    return True


def report_outage(exc: BaseException) -> None:
    """One log line and one Telegram message, not one for every person who tries to sign in."""
    if not _first_report():
        return
    logger.error("The cache does not answer (%s): sign-in by email code and password is off until it does", type(exc.__cause__ or exc).__name__)
    from django_cfg.modules.django_telegram import DjangoTelegram, MessagePriority

    try:
        telegram = DjangoTelegram()
        if telegram.is_configured:
            telegram.send_message(
                "Redis does not answer. Nobody can sign in with an email code or a password until it does. Google and GitHub still work, "
                "and people who are signed in stay signed in.",
                priority=MessagePriority.CRITICAL, dedupe=False, fail_silently=True,
            )
    except Exception as error:  # noqa: BLE001 - the answer to the person does not depend on the alert
        logger.warning("Cache outage alert not sent (%s)", type(error).__name__)


class CacheOutageMixin:
    """For a DRF view that counts tries in the cache: an outage is a 503 the page can word, never an open door."""

    def handle_exception(self, exc):
        if not is_cache_outage(exc):
            return super().handle_exception(exc)
        report_outage(exc)
        response = Response(
            {"error": "Sign-in is unavailable for the moment. Try again in a minute.", "error_code": "sign_in_unavailable"},
            status=503, headers={"Retry-After": str(RETRY_AFTER_SECONDS)},
        )
        response._has_been_logged = True  # Django writes an ERROR for every 5xx; `report_outage` has said it once
        return response


def rate_limited(*, key: str, rate: str, on_outage: bool):
    """`django_ratelimit.ratelimit(block=False)` that survives an outage: `request.limited` is then `on_outage`."""

    def decorator(fn):
        @wraps(fn)
        def wrapped(request, *args, **kwargs):
            try:
                over = is_ratelimited(request=request, fn=fn, key=key, rate=rate, increment=True)
            except Exception as exc:
                if not is_cache_outage(exc):
                    raise
                report_outage(exc)
                over = on_outage
            request.limited = over or getattr(request, "limited", False)
            return fn(request, *args, **kwargs)

        return wrapped

    return decorator


__all__ = ["CacheOutageMixin", "is_cache_outage", "rate_limited", "report_outage"]
