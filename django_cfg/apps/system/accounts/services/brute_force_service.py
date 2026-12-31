"""
Brute-force protection for the credential flows.

Handles:
- Per-email OTP resend cooldown (prevents rapid resend spam)
- Per-email daily OTP budget (limits total emails per day)
- Per-IP OTP request budget (prevents IP-level flooding)
- Per-email failure lockout, namespaced per flow (OTP verify, password login)

Each flow that counts failures gets its OWN cache keys. Sharing them lets a
failure in one flow deny the other, which turns a lockout meant to stop an
attacker into a way to lock out the account's owner.
"""

import hashlib
import logging
from dataclasses import dataclass
from typing import ClassVar, Tuple

from django.core.cache import cache

logger = logging.getLogger(__name__)

# Cache key prefixes
_PREFIX_COOLDOWN = "otp:cooldown"
_PREFIX_HOURLY = "otp:hourly"
_PREFIX_DAILY = "otp:daily"
_PREFIX_VERIFY_FAIL = "otp:verify_fail"
_PREFIX_VERIFY_LOCKOUT = "otp:verify_lockout"
_PREFIX_VERIFY_DAY = "otp:verify_day"
_PREFIX_PASSWORD_FAIL = "password:login_fail"
_PREFIX_PASSWORD_LOCKOUT = "password:login_lockout"


def _hash_identifier(value: str) -> str:
    """Hash email/IP to avoid leaking PII in cache keys."""
    return hashlib.sha256(value.lower().encode()).hexdigest()[:16]


def _hash_mailbox(email: str) -> str:
    """One mailbox, one budget: Gmail delivers ``a.b+1@`` and ``ab@`` to the same person, and both open the same account."""
    from ..models import CustomUser

    return _hash_identifier(CustomUser.objects.canonical_email(email))


def _hash_recipient(email: str) -> str:
    """Who gets the letter, for counting letters only: most providers deliver ``name+tag@`` to ``name@``.

    Accounts and wrong attempts go by ``_hash_mailbox``: ``name+tag@`` stays an account of its own, and must not lock another one.
    """
    from ..models import CustomUser

    local, at, domain = CustomUser.objects.canonical_email(email).rpartition("@")
    return _hash_identifier(f"{local.partition('+')[0] or local}{at}{domain}")


class OTPRequestThrottle:
    """Controls OTP send rate per email and per IP."""

    # Defaults (can be overridden via constance or direct params)
    DEFAULT_COOLDOWN_SECONDS = 30       # Min seconds between resends for same email
    DEFAULT_HOURLY_LIMIT = 10           # Max OTPs per email per hour
    DEFAULT_DAILY_LIMIT = 20            # Max OTPs per email per day
    DEFAULT_IP_MINUTE_LIMIT = 10        # Max OTP requests per IP per minute

    @classmethod
    def _get_cooldown_seconds(cls) -> int:
        try:
            from django.conf import settings
            return getattr(settings, 'OTP_RESEND_COOLDOWN_SECONDS', cls.DEFAULT_COOLDOWN_SECONDS)
        except Exception:
            return cls.DEFAULT_COOLDOWN_SECONDS

    @classmethod
    def cooldown_seconds(cls) -> int:
        """Per-email resend cooldown, as enforced by ``check_email``."""
        return int(cls._get_cooldown_seconds())

    @classmethod
    def _get_daily_limit(cls) -> int:
        try:
            from django.conf import settings
            return getattr(settings, 'OTP_DAILY_LIMIT', cls.DEFAULT_DAILY_LIMIT)
        except Exception:
            return cls.DEFAULT_DAILY_LIMIT

    @classmethod
    def _get_hourly_limit(cls) -> int:
        try:
            from django.conf import settings
            return getattr(settings, 'OTP_HOURLY_LIMIT', cls.DEFAULT_HOURLY_LIMIT)
        except Exception:
            return cls.DEFAULT_HOURLY_LIMIT

    @classmethod
    def check_email(cls, email: str) -> Tuple[bool, str, int]:
        """
        Check if OTP can be sent to this email.

        Returns:
            (allowed, reason, retry_after_seconds)
            - allowed=True means OTP can be sent
            - reason is 'ok', 'cooldown', 'hourly_limit', or 'daily_limit'
            - retry_after is seconds until allowed again (0 if allowed)
        """
        email_hash = _hash_recipient(email)

        # 1. Check resend cooldown
        cooldown_key = f"{_PREFIX_COOLDOWN}:{email_hash}"
        cooldown_ttl = cache.get(cooldown_key)
        if cooldown_ttl is not None:
            # Key exists = still in cooldown. Get remaining TTL.
            remaining = cls._get_cache_ttl(cooldown_key, cls._get_cooldown_seconds())
            logger.info(f"OTP cooldown active for email hash {email_hash}, retry in {remaining}s")
            return False, "cooldown", remaining

        # 2. Check hourly limit
        hourly_key = f"{_PREFIX_HOURLY}:{email_hash}"
        hourly_count = cache.get(hourly_key, 0)
        if hourly_count >= cls._get_hourly_limit():
            remaining = cls._get_cache_ttl(hourly_key, 3600)
            logger.info(f"OTP hourly limit reached for email hash {email_hash}")
            return False, "hourly_limit", remaining

        # 3. Check daily limit
        daily_key = f"{_PREFIX_DAILY}:{email_hash}"
        daily_count = cache.get(daily_key, 0)
        if daily_count >= cls._get_daily_limit():
            remaining = cls._get_cache_ttl(daily_key, 86400)
            logger.info(f"OTP daily limit reached for email hash {email_hash}")
            return False, "daily_limit", remaining

        return True, "ok", 0

    @classmethod
    def record_sent(cls, email: str) -> None:
        """Record an OTP request for this email (cooldown + hourly/daily counters)."""
        email_hash = _hash_recipient(email)
        cooldown_secs = cls._get_cooldown_seconds()

        # Set cooldown
        cooldown_key = f"{_PREFIX_COOLDOWN}:{email_hash}"
        cache.set(cooldown_key, 1, cooldown_secs)

        # Increment hourly counter
        hourly_key = f"{_PREFIX_HOURLY}:{email_hash}"
        try:
            cache.incr(hourly_key)
        except ValueError:
            cache.set(hourly_key, 1, 3600)

        # Increment daily counter
        daily_key = f"{_PREFIX_DAILY}:{email_hash}"
        try:
            cache.incr(daily_key)
        except ValueError:
            cache.set(daily_key, 1, 86400)

    @classmethod
    def _get_cache_ttl(cls, key: str, default_ttl: int) -> int:
        """Estimate remaining TTL for a cache key. Returns default if can't determine."""
        try:
            # django-redis exposes ttl() but BaseCache doesn't declare it.
            # Access via getattr to stay compatible with non-Redis backends.
            from django.core.cache import cache as _cache
            ttl_fn = getattr(_cache, 'ttl', None)
            if callable(ttl_fn):
                raw = ttl_fn(key)
                if raw is not None and isinstance(raw, (int, float)) and raw > 0:
                    return int(raw)
        except Exception:
            pass
        return default_ttl


class OTPVerifyThrottle:
    """Tracks failed OTP verification attempts for brute-force detection.

    **Cache keys are namespaced by ``prefix_fail`` / ``prefix_lockout`` so a
    second credential flow can subclass this without sharing a lockout.**
    They were module constants until 2026-09-11, when the password grant
    arrived and reused this class directly: five wrong password guesses then
    locked the victim out of OTP login too. One account under attack is one
    account, but the flows are not equally exposed — anyone may attempt a
    password, while an OTP code only exists after its owner asked for one — so
    an attacker who cannot guess the password could still deny the legitimate
    route. Namespacing costs nothing and removes that.
    """

    DEFAULT_MAX_ATTEMPTS = 5            # Failed attempts before lockout
    DEFAULT_LOCKOUT_SECONDS = 900       # 15 minutes lockout
    DEFAULT_WINDOW_SECONDS = 600        # 10-minute window (matches OTP TTL)

    #: Cache key namespaces. A subclass overrides both to get its own lockout.
    prefix_fail = _PREFIX_VERIFY_FAIL
    prefix_lockout = _PREFIX_VERIFY_LOCKOUT

    #: Named in log lines so a lockout says which flow triggered it.
    flow_label = "OTP verify"

    @classmethod
    def _get_max_attempts(cls) -> int:
        try:
            from django.conf import settings
            return getattr(settings, 'OTP_MAX_VERIFY_ATTEMPTS', cls.DEFAULT_MAX_ATTEMPTS)
        except Exception:
            return cls.DEFAULT_MAX_ATTEMPTS

    @classmethod
    def _get_lockout_seconds(cls) -> int:
        try:
            from django.conf import settings
            return getattr(settings, 'OTP_VERIFY_LOCKOUT_SECONDS', cls.DEFAULT_LOCKOUT_SECONDS)
        except Exception:
            return cls.DEFAULT_LOCKOUT_SECONDS

    @classmethod
    def is_locked(cls, email: str) -> Tuple[bool, int]:
        """
        Check if this email is locked out from verifying OTPs.

        Returns:
            (locked, retry_after_seconds)
        """
        email_hash = _hash_mailbox(email)
        lockout_key = f"{cls.prefix_lockout}:{email_hash}"

        if cache.get(lockout_key):
            remaining = OTPRequestThrottle._get_cache_ttl(lockout_key, cls._get_lockout_seconds())
            return True, remaining

        return False, 0

    @classmethod
    def record_failure(cls, email: str) -> Tuple[bool, int]:
        """
        Record a failed OTP verification attempt.

        Returns:
            (just_locked_out, attempts_remaining)
            - just_locked_out=True if this failure triggered lockout
            - attempts_remaining is how many more attempts before lockout
        """
        email_hash = _hash_mailbox(email)
        fail_key = f"{cls.prefix_fail}:{email_hash}"
        lockout_key = f"{cls.prefix_lockout}:{email_hash}"

        window = cls.DEFAULT_WINDOW_SECONDS
        max_attempts = cls._get_max_attempts()

        # `add` is atomic and only writes when the key is absent, so two
        # concurrent first failures cannot both reset the counter to 1 the way
        # `set` in an except branch did — that let a burst of guesses register
        # as one and delayed the lockout past max_attempts.
        if cache.add(fail_key, 1, window):
            count = 1
        else:
            try:
                count = cache.incr(fail_key)
            except ValueError:
                # The key expired between `add` and `incr`; the window has
                # rolled over, so this failure starts the next one.
                cache.set(fail_key, 1, window)
                count = 1

        attempts_remaining = max(0, max_attempts - count)

        if count >= max_attempts:
            # Trigger lockout
            lockout_secs = cls._get_lockout_seconds()
            cache.set(lockout_key, 1, lockout_secs)
            cache.delete(fail_key)  # Reset counter after lockout
            logger.warning(
                f"{cls.flow_label} brute-force lockout triggered for email hash "
                f"{email_hash}, locked for {lockout_secs}s"
            )
            return True, 0

        return False, attempts_remaining

    @classmethod
    def record_success(cls, email: str) -> None:
        """Clear failure counters on successful verification."""
        email_hash = _hash_mailbox(email)
        cache.delete(f"{cls.prefix_fail}:{email_hash}")
        cache.delete(f"{cls.prefix_lockout}:{email_hash}")
        logger.debug(
            f"{cls.flow_label} counters reset on success for email hash {email_hash}"
        )


@dataclass(frozen=True)
class DayTries:
    """So many tries within a day, counted under one key. A try is taken before the code is compared."""

    key: str
    most: int
    DAY_SECONDS: ClassVar[int] = 86400

    def used_up(self) -> Tuple[bool, int]:
        """(no tries left today, seconds until there are again)"""
        if (cache.get(self.key) or 0) < self.most:
            return False, 0
        return True, OTPRequestThrottle._get_cache_ttl(self.key, self.DAY_SECONDS)

    def take(self) -> int:
        """Take one try and return its number today; 0 when none is left."""
        number = 1
        if not cache.add(self.key, 1, self.DAY_SECONDS):
            try:
                number = cache.incr(self.key)
            except ValueError:  # the day ended between the two calls
                cache.add(self.key, 1, self.DAY_SECONDS)
        return 0 if number > self.most else number

    def give_back(self) -> None:
        """The code was right: that was not a guess."""
        try:
            cache.decr(self.key)
        except ValueError:
            pass


class CodeGuessLimit:
    """At most ``OTP_DAILY_WRONG_TRIES`` wrong codes a day for one address.

    The 15-minute lockout alone allowed 100 guesses a day: 5 for each of 20 codes. A try is taken *before* the code is
    compared, so a burst of parallel guesses cannot pass the limit. Only tries against a live code count: without one
    there is nothing to guess, and wrong codes sent at random must not use up somebody's day.
    """

    DEFAULT_TRIES = 15
    DAY_SECONDS = 86400

    @classmethod
    def tries(cls) -> int:
        from django.conf import settings

        return int(getattr(settings, "OTP_DAILY_WRONG_TRIES", cls.DEFAULT_TRIES))

    @staticmethod
    def _key(email: str) -> str:
        return f"{_PREFIX_VERIFY_DAY}:{_hash_mailbox(email)}"

    @classmethod
    def of(cls, email: str) -> DayTries:
        return DayTries(cls._key(email), cls.tries())

    @classmethod
    def used_up(cls, email: str) -> Tuple[bool, int]:
        """(no tries left today, seconds until there are again)"""
        return cls.of(email).used_up()

    @classmethod
    def take(cls, email: str) -> int:
        """Take one try and return its number today; 0 when none is left."""
        return cls.of(email).take()

    @classmethod
    def give_back(cls, email: str) -> None:
        """The code was right: that was not a guess."""
        cls.of(email).give_back()


class PasswordLoginThrottle(OTPVerifyThrottle):
    """Failed password attempts, counted separately from OTP verification.

    Same thresholds, its own cache keys. Sharing them would let a password
    guesser lock the account owner out of OTP login — a denial of the one
    route still available to them.

    A shared per-IP limit still applies on top of this; that one is deliberate,
    since it counts an attacker rather than a victim.
    """

    prefix_fail = _PREFIX_PASSWORD_FAIL
    prefix_lockout = _PREFIX_PASSWORD_LOCKOUT
    flow_label = "Password login"


class SecondFactorThrottle(OTPVerifyThrottle):
    """Wrong authenticator codes of one person, over all their challenges.

    A challenge ends after a few wrong codes, but whoever has the first factor can start as many as they like, and the page
    that switches the second factor off takes a code as well.
    """

    prefix_fail = "totp:verify_fail"
    prefix_lockout = "totp:verify_lockout"
    flow_label = "Second factor"

    @classmethod
    def _get_max_attempts(cls) -> int:
        from django.conf import settings

        return int(getattr(settings, "TOTP_MAX_VERIFY_ATTEMPTS", 10))


__all__ = ["CodeGuessLimit", "OTPRequestThrottle", "OTPVerifyThrottle", "PasswordLoginThrottle", "SecondFactorThrottle"]
