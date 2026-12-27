"""Send the leads that wait, now and here; or say how many wait."""

import json
from dataclasses import asdict

from django.core.management.base import BaseCommand, CommandError

from django_cfg.modules.django_leads import client, delivery


class Command(BaseCommand):
    help = "Send the leads that are due, without a queue. --status only counts them. --check only asks the receiver whether it would store a lead."

    def add_arguments(self, parser):
        parser.add_argument("--check", action="store_true", help="Only ask the receiver; exit 1 when it is not ready.")
        parser.add_argument("--status", action="store_true", help="Only count what waits; exit 1 when leads wait too long or were refused.")
        parser.add_argument("--json", action="store_true", help="With --status: for a monitor.")
        parser.add_argument("--limit", type=int, default=200)

    def handle(self, *args, **options):
        if options["status"]:
            now = delivery.standing()
            self.stdout.write(json.dumps({"fine": now.fine, **asdict(now)}) if options["json"] else str(now))
            if not now.fine:
                raise CommandError("Leads wait too long or were refused.")
            return
        if options["check"]:
            if not client.ready():
                raise CommandError("The receiver is not ready or does not answer.")
            self.stdout.write("The receiver is ready. The key is proved by the first lead.")
            return
        found = delivery.sweep(options["limit"], send=delivery.deliver)
        self.stdout.write(", ".join(f"{name}: {value}" for name, value in found.items()))
