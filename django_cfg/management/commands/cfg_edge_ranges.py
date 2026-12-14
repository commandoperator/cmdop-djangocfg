"""
cfg_edge_ranges - show or refresh the Cloudflare ranges `core/edge.py` trusts.

    python manage.py cfg_edge_ranges              # print what is in use and where it came from
    python manage.py cfg_edge_ranges --refresh    # fetch api.cloudflare.com/client/v4/ips into the database

The runtime never fetches. The stored ranges win over the bundled copy, and running processes pick them up within a
minute (no restart). With django_rq on, django-cfg schedules the refresh itself (daily).
"""
from __future__ import annotations

from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Show or refresh the Cloudflare edge ranges used to trust CF-* headers"

    def add_arguments(self, parser):
        parser.add_argument("--refresh", action="store_true", help="Fetch Cloudflare's ranges and store them")

    def handle(self, *args, **options):
        from django_cfg.apps.system.refreshed import store
        from django_cfg.core.edge import CLOUDFLARE_API, _slot, cloudflare_networks, ranges_source, refresh_cloudflare_ranges
        from django_cfg.core.edge_ranges import FETCHED

        if options["refresh"]:
            try:
                count = refresh_cloudflare_ranges()
            except Exception as exc:  # noqa: BLE001
                raise CommandError(f"Could not refresh Cloudflare ranges from {CLOUDFLARE_API}: {exc}") from exc
            self.stdout.write(self.style.SUCCESS(f"Stored {count} Cloudflare ranges; running processes pick them up within a minute."))
            return

        _slot().check()
        _, source = ranges_source()
        if source == "database":
            snap = _slot().snapshot
            source = f"database, fetched {snap.fetched_at:%Y-%m-%d %H:%M} UTC"
            if snap.error:
                source += f"; last refresh failed: {snap.error}"
        elif source == "bundled":
            source = f"bundled ({FETCHED})"
        networks = cloudflare_networks()
        self.stdout.write(f"{len(networks)} Cloudflare ranges in use, from {source}")
        for network in networks:
            self.stdout.write(f"  {network}")
