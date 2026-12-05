"""Trusted operator command. No public/MCP endpoint or external request."""

import json
from django.core.management.base import BaseCommand, CommandError
from django_cfg.apps.tools.knowledge.health import collect_index_health


class Command(BaseCommand):
    help = "Report local knowledge indexing and finite allocation status without provider or queue calls."
    requires_system_checks = []

    def add_arguments(self, parser):
        parser.add_argument("--json", action="store_true")

    def handle(self, *args, **options):
        result = collect_index_health()
        if options["json"]:
            self.stdout.write(json.dumps(result, sort_keys=True))
        else:
            for name, value in result.items():
                self.stdout.write(f"{name}: {value if value is not None else 'n/a'}")
        if result["status"] in ("unknown", "degraded"):
            raise CommandError("Knowledge index requires operator review.")
