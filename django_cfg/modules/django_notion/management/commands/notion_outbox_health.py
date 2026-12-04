"""Operator-only health snapshot; never contacts Notion or sends a lead."""

import json

from django.core.management.base import BaseCommand, CommandError

from django_cfg.modules.django_notion.health import collect_outbox_health


class Command(BaseCommand):
    help = (
        "Read local Notion outbox counts and backlog age (no external calls or writes). "
        "Exit nonzero for dead rows or unavailable metrics."
    )

    # This operator check remains usable when unrelated system checks fail.
    requires_system_checks = []

    def add_arguments(self, parser):
        parser.add_argument("--json", action="store_true", help="Emit the machine-readable snapshot.")

    def handle(self, *args, **options):
        snapshot = collect_outbox_health()
        if options["json"]:
            self.stdout.write(json.dumps(snapshot, sort_keys=True))
        else:
            for name, value in snapshot.items():
                self.stdout.write(f"{name}: {value if value is not None else 'n/a'}")

        if snapshot["status"] == "degraded":
            raise CommandError("Notion outbox has dead rows; operator attention required.")
        if snapshot["status"] == "unknown":
            raise CommandError("Notion outbox metrics unavailable.")
