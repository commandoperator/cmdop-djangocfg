"""
Management command to reset OTP throttle/rate-limit state for one or all emails.

Also ends the pause after a day's wrong codes were used up (the log says so at ERROR). Make sure who is asking: a guesser
gets new tries too.

Usage:
    uv run python manage.py otp_reset_throttle --email user@example.com
    uv run python manage.py otp_reset_throttle --all
"""

from django.core.cache import cache
from django.core.management.base import BaseCommand

from django_cfg.apps.system.accounts.models import CustomUser
from django_cfg.apps.system.accounts.services.brute_force_service import (
    _PREFIX_COOLDOWN,
    _PREFIX_DAILY,
    _PREFIX_HOURLY,
    _PREFIX_VERIFY_DAY,
    _PREFIX_VERIFY_FAIL,
    _PREFIX_VERIFY_LOCKOUT,
    _hash_mailbox,
    _hash_recipient,
)

_ALL_PREFIXES = [
    _PREFIX_COOLDOWN,
    _PREFIX_HOURLY,
    _PREFIX_DAILY,
    _PREFIX_VERIFY_DAY,
    _PREFIX_VERIFY_FAIL,
    _PREFIX_VERIFY_LOCKOUT,
]


class Command(BaseCommand):
    help = "Reset OTP throttle / rate-limit cache for a specific email or all emails"

    def add_arguments(self, parser):
        group = parser.add_mutually_exclusive_group(required=True)
        group.add_argument("--email", type=str, help="Email address to reset")
        group.add_argument("--all", action="store_true", help="Reset ALL otp:* cache keys (dev only)")

    def handle(self, *args, **options):
        if options["all"]:
            self._reset_all()
        else:
            self._reset_email(options["email"])

    def _reset_email(self, email: str):
        address = CustomUser.objects.clean_email(email) or email
        deleted = []
        for prefix in _ALL_PREFIXES:
            # letters are counted by who gets them, wrong codes by account
            if any([cache.delete(f"{prefix}:{digest}") for digest in {_hash_mailbox(address), _hash_recipient(address)}]):
                deleted.append(prefix.split(":")[-1])

        if deleted:
            self.stdout.write(self.style.SUCCESS(
                f"✅ Cleared throttle for {email}: {', '.join(deleted)}"
            ))
        else:
            self.stdout.write(self.style.WARNING(
                f"⚠️  No active throttle keys found for {email} (already clear)"
            ))

    def _reset_all(self):
        try:
            # django-redis exposes keys(); locmem doesn't
            keys_fn = getattr(cache, "keys", None)
            if callable(keys_fn):
                all_keys = list(keys_fn("otp:*"))  # type: ignore[arg-type]
                count = len(all_keys)
                for key in all_keys:
                    cache.delete(key)
                self.stdout.write(self.style.SUCCESS(
                    f"✅ Deleted {count} otp:* cache keys"
                ))
            else:
                # Fallback: clear the whole cache (locmem / file)
                cache.clear()
                self.stdout.write(self.style.WARNING(
                    "⚠️  Backend doesn't support key scan — cleared entire cache"
                ))
        except Exception as exc:
            self.stdout.write(self.style.ERROR(f"❌ Error: {exc}"))
