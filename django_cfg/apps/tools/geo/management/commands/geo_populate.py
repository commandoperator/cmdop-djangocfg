"""
Management command to populate geo database.

Usage:
    python manage.py geo_populate
    python manage.py geo_populate --check              # How this database differs; writes nothing
    python manage.py geo_populate --force              # Put right the places that are here
    python manage.py geo_populate --force --add-new    # ... and add the ones that are really new
    python manage.py geo_populate --countries BB,BS,KY # Only these markets

Without a filter this imports the full dr5hn dataset (250 countries, ~5,000
states, ~150,000 cities). Projects serving a handful of markets should set
``GeoConfig(countries=[...])`` instead and keep the tables proportional to
their actual coverage.
"""

from django.core.management.base import BaseCommand
from django.db import router


class Command(BaseCommand):
    help = "Populate Geo from the installed reference dataset"

    def add_arguments(self, parser):
        parser.add_argument(
            "--force",
            action="store_true",
            help="Put right the rows that exist (hidden places stay hidden); a country with no rows yet is loaded whole"
        )
        parser.add_argument(
            "--add-new",
            action="store_true",
            help="With --force: also add places that are new in the installed data, except those already here under another id"
        )
        parser.add_argument(
            "--check",
            action="store_true",
            help="Show per country how the cities here differ from the installed data, and write nothing"
        )
        parser.add_argument(
            "--clear-cache",
            action="store_true",
            help="Remove loose legacy JSON cache files before populating"
        )
        parser.add_argument(
            "--countries",
            type=str,
            default=None,
            help=(
                "Comma-separated ISO2 codes to import, e.g. 'BB,BS,KY'. "
                "Overrides GeoConfig.countries. States and cities are "
                "restricted to the selected countries."
            ),
        )

    def _resolve_countries(self, cli_value: str | None) -> list[str]:
        """CLI flag wins over ``GeoConfig.countries``; otherwise fall back to it.

        The config is the durable declaration of what a project covers; the
        flag is for a one-off import. Reading the config here means a project
        that declares its markets does not have to repeat them on every run.
        """
        if cli_value:
            return [code.strip().upper() for code in cli_value.split(",") if code.strip()]

        try:
            from django_cfg.core.state import get_current_config

            geo = getattr(get_current_config(), "geo", None)
            return list(getattr(geo, "countries", []) or [])
        except Exception:
            # No config available (bare Django, tests) — import everything,
            # which is the historical behaviour.
            return []

    def _report(self, table) -> None:
        from django_cfg.apps.tools.geo.models import Country
        from django_cfg.apps.tools.geo.services.comparison import Kind

        columns = {
            Kind.MOVED: "moved", Kind.RENAMED: "renamed", Kind.NEW: "new", Kind.DOUBLE: "doubles of a city here",
            Kind.OTHER_PLACE: "id names another place", Kind.MISSING: "not in the data any more",
        }
        codes = dict(Country.objects.values_list("pk", "iso2"))

        def line(counts) -> str:
            return ", ".join(f"{counts[kind]} {label}" for kind, label in columns.items() if counts[kind])

        for pk, counts in sorted(table.counts.items(), key=lambda item: codes.get(item[0], "")):
            if line(counts):
                self.stdout.write(f"{codes.get(pk, pk)}: {line(counts)}")
        total = line(table.total())
        if not total:
            self.stdout.write(self.style.SUCCESS("The cities are the same as in the installed data."))
            return
        self.stdout.write(self.style.WARNING(f"Cities, all: {total}"))
        self.stdout.write(
            "--force corrects the moved and renamed ones. --force --add-new also adds the new ones. "
            "The other three are never touched: decide about them yourself."
        )

    def handle(self, *args, **options):
        from django_cfg.apps.tools.geo.models import Country
        from django_cfg.apps.tools.geo.services.loader import GeoDataLoader

        loader = GeoDataLoader()

        countries = self._resolve_countries(options.get("countries"))
        if countries:
            self.stdout.write(f"Country filter: {', '.join(countries)}")

        if options["check"]:
            self._report(loader.compare(countries))
            return

        # Clear cache if requested
        if options["clear_cache"]:
            loader.clear_cache()
            self.stdout.write(self.style.SUCCESS("Cache cleared"))

        # Check if data exists
        existing = Country.objects.db_manager(router.db_for_write(Country))
        if not options["force"] and existing.exists():
            count = existing.count()
            self.stdout.write(
                self.style.WARNING(
                    f"Geo data already exists ({count} countries). "
                    "--check shows how it differs from the installed data, --force puts it right."
                )
            )
            return

        # Populate database
        self.stdout.write("Populating geo database...")
        try:
            stats = loader.populate_database(
                force=options["force"],
                countries=countries,
                add_new=options["add_new"],
            )
            self.stdout.write(
                self.style.SUCCESS(
                    f"Geo database populated: "
                    f"{stats['countries']} countries, "
                    f"{stats['states']} states, "
                    f"{stats['cities']} cities"
                )
            )
        except Exception as e:
            self.stdout.write(self.style.ERROR(f"Failed to populate: {e}"))
            raise
