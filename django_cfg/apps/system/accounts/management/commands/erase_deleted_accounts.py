"""Erase the address of accounts deleted longer ago than ``account_erase_after_days``. The scheduler does it daily; this is the manual form.
Also the only one that catches up on many overdue accounts: the daily job holds then and says so in the log.

    python manage.py erase_deleted_accounts --dry-run    # who is due, by id
    python manage.py erase_deleted_accounts
"""

from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Erase the address of accounts deleted longer ago than account_erase_after_days (cannot be undone)"

    def add_arguments(self, parser):
        parser.add_argument("--dry-run", action="store_true", help="Only show which accounts are due")

    def handle(self, *args, **options):
        from ...services.erasure import due_accounts, erase_after_days, erase_deleted_accounts

        days = erase_after_days()
        if days is None:
            raise CommandError("account_erase_after_days is not set: deleted accounts keep their address. Nothing was done.")
        if options["dry_run"]:
            rows = list(due_accounts(days).values_list("pk", "deleted_at"))
            self.stdout.write(f"due after {days} days: {len(rows)}")
            for pk, deleted_at in rows:
                self.stdout.write(f"  user {pk}, deleted {deleted_at:%Y-%m-%d}")
            return
        result = erase_deleted_accounts(by_hand=True)
        self.stdout.write(f"erased: {result['erased']}, failed: {result['failed']}")
        if result["failed"]:
            raise CommandError("Some accounts were not erased; the log says why.")
