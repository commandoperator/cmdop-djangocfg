"""Letters that were never sent, per month and type.

    python manage.py mail_stuck
"""

import json

from django.core.management.base import BaseCommand

from ...services.stuck import STUCK_AFTER, by_month, stuck_letters


class Command(BaseCommand):
    help = "Count letters that stayed queued (their process ended before they were sent). No addresses; sends nothing"

    def add_arguments(self, parser):
        parser.add_argument("--json", action="store_true")

    def handle(self, *args, **options):
        rows = by_month(stuck_letters())
        if options["json"]:
            self.stdout.write(json.dumps([{"month": m, "type": k, "letters": n} for m, k, n in rows]))
            return
        if not rows:
            self.stdout.write(f"No letter has been queued for more than {STUCK_AFTER.seconds // 60} minutes.")
            return
        for month, key, count in rows:
            self.stdout.write(f"{month}  {count:>5}  {key}")
        self.stdout.write(f"Never sent: {sum(n for _m, _k, n in rows)}. They are not sent again.")
