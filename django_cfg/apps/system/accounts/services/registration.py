"""The one rule for creating an account by signing in: ``DjangoConfig.registration``."""

from __future__ import annotations

import hashlib
import ipaddress
import logging

from django.core.cache import cache
from django.utils import timezone
from django.utils.module_loading import import_string

from django_cfg.models.api.registration import RegistrationConfig

logger = logging.getLogger(__name__)


def registration_config() -> RegistrationConfig:
    from django_cfg.core.state import get_current_config

    found = getattr(get_current_config(), "registration", None)
    return found if isinstance(found, RegistrationConfig) else RegistrationConfig()


def may_register(email: str, site_key: str | None = None) -> bool:
    """May somebody who proved ``email`` get a new account? An existing account never needs this."""
    config = registration_config()
    if config.mode == "open":
        return True
    from ..models import CustomUser

    address = CustomUser.objects.clean_email(email)
    if not address:
        return False
    canonical = CustomUser.objects.canonical_email
    domain = "@" + address.rpartition("@")[2]
    if any(item == domain or canonical(item) == canonical(address) for item in config.invited):
        return True
    if not config.is_invited:
        return False
    try:
        return import_string(config.is_invited)(address, site_key) is True
    except Exception as exc:  # noqa: BLE001 - a broken hook must not open registration
        logger.error("registration.is_invited failed (%s); treated as not invited", type(exc).__name__)
        return False


def unproven_users():
    """Rows nobody ever proved: no verified email, sign-in, password, provider, role or admin who made them.

    Until django-cfg 2.4.227 any code request created such a row, also for somebody else's address. A row your own code
    created looks the same: set ``is_email_verified``, or invite the address.
    """
    from django.apps import apps
    from django.db.models import CharField, Exists, OuterRef, Q
    from django.db.models.functions import Cast

    from ..models import CustomUser, OAuthConnection

    rows = CustomUser.objects.filter(
        Q(password="") | Q(password__startswith="!"), deleted_at__isnull=True, is_email_verified=False, last_login__isnull=True,
        is_staff=False, is_superuser=False, is_test_account=False,
    ).exclude(Exists(OAuthConnection.objects.filter(user=OuterRef("pk"))))
    if apps.is_installed("django.contrib.admin"):
        from django.contrib.admin.models import ADDITION, LogEntry
        from django.contrib.contenttypes.models import ContentType

        rows = rows.exclude(Exists(LogEntry.objects.filter(
            action_flag=ADDITION, content_type=ContentType.objects.get_for_model(CustomUser),
            object_id=Cast(OuterRef("pk"), CharField()),
        )))
    return rows


def has_account(user) -> bool:
    """Is this row an account? With closed registration a row nobody ever proved is not: a stranger may have made it."""
    if user is None:
        return False
    return registration_config().mode == "open" or not unproven_users().filter(pk=user.pk).exists()


def _count(key: str) -> int | None:
    """Count one more today. None when the cache does not answer."""
    try:
        if cache.add(key, 1, 2 * 86400):
            return 1
        try:
            return cache.incr(key)
        except ValueError:  # evicted in between
            cache.set(key, 1, 2 * 86400)
            return 1
    except Exception as exc:  # noqa: BLE001 - whatever the backend raises
        logger.warning("Sign-in code counter unavailable (%s)", type(exc).__name__)
        return None


def _used(key: str) -> int | None:
    """How many today, without counting. None when the cache does not answer."""
    try:
        return int(cache.get(key) or 0)
    except Exception as exc:  # noqa: BLE001 - whatever the backend raises
        logger.warning("Sign-in code counter unavailable (%s)", type(exc).__name__)
        return None


#: The second half of a site's day is for networks that asked for few codes today: up to this many each.
RESERVE_CODES_PER_NETWORK = 3


def _network(ip_address: str, v4: int, v6: int) -> str:
    """The network an address belongs to. "" for anything not public: behind a proxy that hides the visitor
    every address is the proxy's, and one bucket for everybody would close sign-up."""
    try:
        ip = ipaddress.ip_address(ip_address)
    except ValueError:
        return ""
    if not ip.is_global:
        return ""
    return str(ipaddress.ip_network(f"{ip}/{v6 if ip.version == 6 else v4}", strict=False))


def _site_key_of_the_day(site: str) -> str:
    return f"otp:new_address:{site}:{timezone.now():%Y%m%d}"


def _sender_key(kind: str, site: str, network: str) -> str:
    return f"otp:{kind}:{site}:{hashlib.sha256(network.encode()).hexdigest()[:16]}:{timezone.now():%Y%m%d}"


def take_new_address_code(site_key: str | None = None, ip_address: str = "") -> bool:
    """Count one code email to an address without an account. False when it must not be sent.

    The sender's own limit comes first, so one IP cannot use up the site's day. Nor can a few networks: when half of the day is gone,
    the rest is for networks (IPv4 /24, IPv6 /48) that asked for no more than ``RESERVE_CODES_PER_NETWORK`` today, and what is refused
    to the others is not counted. Without a working cache the answer is False, with an ERROR: an uncounted flood is worse than a
    sign-up that has to be tried again.
    """
    config, site = registration_config(), site_key or "default"
    sender = _network(ip_address, 32, 64)
    if config.new_address_codes_per_ip_day is not None and sender:
        count = _count(_sender_key("new_address_ip", site, sender))
        if count is None:
            return _uncounted()
        if count > config.new_address_codes_per_ip_day:
            if count == config.new_address_codes_per_ip_day + 1:
                logger.warning("Sign-in codes to new addresses stopped for one IP until tomorrow (UTC) on site %s", site)
            return False
    limit = config.new_address_codes_per_day
    if limit is None:
        return True
    if sender:
        asked, used = _count(_sender_key("new_address_net", site, _network(ip_address, 24, 48))), _used(_site_key_of_the_day(site))
        if asked is None or used is None:
            return _uncounted()
        if asked > RESERVE_CODES_PER_NETWORK and limit - limit // 2 <= used < limit:
            return False
    count = _count(_site_key_of_the_day(site))
    if count is None:
        return _uncounted()
    if count == limit - limit // 2 and limit > 1:
        logger.warning(
            "Half of today's sign-in codes for new addresses are used on site %s (%d of %d). The rest is for networks with at most %d codes "
            "today. See `manage.py new_address_codes`.", site, count, limit, RESERVE_CODES_PER_NETWORK,
        )
    if count == limit + 1:
        logger.error(
            "Sign-in codes to new addresses stopped until tomorrow (UTC) on site %s: %d sent today. A flood, or raise "
            "registration.new_address_codes_per_day. Existing accounts still get their codes. "
            "`manage.py new_address_codes --reset` opens the day again.", site, limit,
        )
        from ..signals import send_security_telegram_alert

        send_security_telegram_alert("Sign-in codes to new addresses stopped", "-", {"Site": site, "Sent today": limit})
    return count <= limit


def new_address_codes_today(site: str) -> int | None:
    """How many of the site's codes for new addresses are used today; None when the cache does not answer."""
    used, limit = _used(_site_key_of_the_day(site)), registration_config().new_address_codes_per_day
    return used if used is None or limit is None else min(used, limit)


def reopen_new_address_codes(site: str) -> None:
    """Give the site its whole day again. What single IPs and networks have used stays counted, so a flood is not let in with the rest."""
    cache.delete(_site_key_of_the_day(site))


def _uncounted() -> bool:
    logger.error("Sign-in code to a new address not sent: the cache is down, so the daily limits cannot be counted")
    return False


__all__ = [
    "has_account", "may_register", "new_address_codes_today", "registration_config", "reopen_new_address_codes", "take_new_address_code",
    "unproven_users",
]
