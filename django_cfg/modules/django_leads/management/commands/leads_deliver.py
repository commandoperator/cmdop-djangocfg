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
            all_of_them = delivery.standings()
            fine = all(one.fine for one in all_of_them)
            if options["json"]:
                told = {one.receiver: {"fine": one.fine, **{name: value for name, value in asdict(one).items() if name not in ("receiver", "gone")}} for one in all_of_them}
                self.stdout.write(json.dumps(told[""] if list(told) == [""] else {"fine": fine, "receivers": told}))  # one receiver: as before there were names
            else:
                self.stdout.write("\n".join(map(str, all_of_them)))
            if not fine:
                raise CommandError("Leads wait too long or were refused.")
            return
        if options["check"]:
            silent = [name for name, receiver in client.receivers().items() if not client.ready(receiver=receiver)]
            if silent:
                raise CommandError(f"Not ready or no answer: {', '.join(name or 'the receiver' for name in silent)}.")
            self.stdout.write("Every receiver is ready. The key is proved by the first lead.")
            return
        if all(receiver.sent_elsewhere for receiver in client.receivers().values()):
            raise CommandError("This process has no key (sent_elsewhere): run it where the worker runs.")
        found = delivery.sweep(options["limit"], send=delivery.deliver)
        self.stdout.write(", ".join(f"{name}: {value}" for name, value in found.items()))
