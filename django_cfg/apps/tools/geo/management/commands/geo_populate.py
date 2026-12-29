"""
Management command to populate geo database.

Usage:
    python manage.py geo_populate
    python manage.py geo_populate --check              # How this database differs; writes nothing
    python manage.py geo_populate --force              # Put right the places that are here
    python manage.py geo_populate --force --add-new    # ... and add the ones that are really new
    python manage.py geo_populate --countries BB,BS,KY # Only these markets

    # Villages, islands, beaches and other spellings, for GeoConfig(sources=[GeoNames(...)])
    python manage.py geo_populate --source geonames            # What would change; writes nothing (the same as --check)
    python manage.py geo_populate --source geonames --apply    # Write it
    python manage.py geo_populate --source geonames --file DIR # From files that are already there: XX.zip or XX.txt, admin1CodesASCII.txt

    # The project's own places and corrected cities, for GeoConfig(own_places="myproject.geo_places.PLACES")
    python manage.py geo_populate --source own                 # What would change, and what the list no longer needs; writes nothing
    python manage.py geo_populate --source own --apply         # Write it

Without a filter this imports the full dr5hn dataset (250 countries, ~5,000
states, ~150,000 cities). Projects serving a handful of markets should set
``GeoConfig(countries=[...])`` instead and keep the tables proportional to
their actual coverage.
"""

from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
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
        parser.add_argument(
            "--source",
            choices=["geonames", "own"],
            help="Load places from this source of GeoConfig(sources=[...]), or the project's own list (own_places), instead of the installed dataset"
        )
        parser.add_argument("--apply", action="store_true", help="With --source: write. Without it the run only shows what it would change")
        parser.add_argument("--file", metavar="DIR", type=Path, help="With --source: read the files in this folder and fetch nothing")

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

    def _load_places(self, options) -> None:
        """Each country is a transaction of its own: one that fails leaves the others as they are loaded."""
        from django_cfg.apps.tools.geo.services.geonames import GeoNamesError
        from django_cfg.apps.tools.geo.services.places import PlaceLoader
        from django_cfg.core.state import get_current_config

        geo = getattr(get_current_config(), "geo", None)
        if not (geo and geo.sources):
            raise CommandError('The config names no source: geo = GeoConfig(sources=[GeoNames(countries=["BB"])])')
        if (folder := options["file"]) and not folder.is_dir():
            raise CommandError(f"{folder} is not a folder.")
        [source], write = geo.sources, options["apply"]
        chosen = self._resolve_countries(options["countries"]) if options["countries"] else source.all_countries
        if unknown := [code for code in chosen if code not in source.all_countries]:
            raise CommandError(f"The source is not configured for {', '.join(unknown)}.")

        loader, failed = PlaceLoader(source, folder), []
        for code in chosen:
            try:
                self._report_places(loader.run(code, write), write)
            except GeoNamesError as error:
                failed.append(code)
                self.stderr.write(self.style.ERROR(f"{code}: not loaded. {error}"))
        if not options["countries"]:
            for code, count in loader.left_out(write).items():
                self.stdout.write(f"{code}: not in the config any more, {count} places {'switched off' if write else 'to switch off'}")
        if failed:
            # On stdout too: somebody who keeps only that must not take the load for a whole one.
            self.stdout.write(self.style.WARNING(f"{'Written' if write else 'Shown'}, but not {', '.join(failed)}: see the errors."))
            raise CommandError(f"Not loaded: {', '.join(failed)}.")
        self.stdout.write(self.style.SUCCESS("Written.") if write else "Nothing was written. --apply writes it.")

    def _report_places(self, report, write: bool) -> None:
        to = "" if write else "to be "
        self.stdout.write(
            f"{report.country}: {report.in_source} places in the source, {report.same_as_a_city} of them a city of ours. "
            f"Places {to}added {report.added}, {to}changed {report.changed}, {to}switched off {report.switched_off}; "
            f"spellings {to}added {report.spellings_added}, {to}removed {report.spellings_removed}"
        )
        for division in report.divisions:
            self.stdout.write(f"  {division.admin1.code} {division.admin1.name}: {self._province(division, report.states, write)}")

    def _province(self, division, states, write: bool) -> str:
        if division.by == "name":
            return f"{states[division.state_id]} ({division.state_id}), by name"
        if division.by == "new":
            return self.style.WARNING(f"{'NEW' if write else 'WOULD BE NEW'} province {division.state_id}, no city of ours is near")
        if division.by == "nearest towns":
            found = ", ".join(f"{states.get(pk, 'no province')} {count}" for pk, count in division.places.most_common())
            return f"by the nearest towns: {found or 'no places of these kinds'}"
        return "no places"

    def _load_own_places(self, options) -> None:
        from django_cfg.apps.tools.geo.services.own_places import OwnPlaceLoader, OwnPlacesError, read_list
        from django_cfg.apps.tools.geo.services.own_rows import own_places_path

        if not (path := own_places_path()):
            raise CommandError('The config names no places of its own: geo = GeoConfig(own_places="myproject.geo_places.PLACES")')
        if options["countries"] or options["file"]:
            raise CommandError("--countries and --file are not for --source own: the list is loaded as a whole.")
        write = options["apply"]
        try:
            loader = OwnPlaceLoader(read_list(path))
            report = loader.run(write)
        except OwnPlacesError as error:
            for problem in error.problems:
                self.stderr.write(self.style.ERROR(f"  {problem}"))
            raise CommandError(f"{path}: nothing was written, {len(error.problems)} to put right.") from error
        self._report_own_places(report, write)
        if not write:
            for key, why in loader.needless().items():
                self.stdout.write(self.style.WARNING(f"  needless: {key}: {why}"))
        self.stdout.write(self.style.SUCCESS("Written.") if write else "Nothing was written. --apply writes it.")

    def _report_own_places(self, report, write: bool) -> None:
        to = "" if write else "to be "
        self.stdout.write(
            f"{report.in_list} entries in the list, {report.corrected_cities} of them the point of a city. "
            f"Rows {to}added {len(report.added)}, {to}changed {len(report.changed)}, {to}switched off {len(report.switched_off)}; "
            f"spellings {to}added {report.spellings_added}, {to}removed {report.spellings_removed}"
        )
        for label, keys in (("added", report.added), ("switched off", report.switched_off)):
            if keys:
                self.stdout.write(f"  {to}{label}: {', '.join(keys)}")
        for key, fields in report.changed.items():
            self.stdout.write(f"  {to}changed: {key} ({', '.join(fields)})")
        for warning in report.warnings:
            self.stdout.write(self.style.WARNING(f"  look at {warning}"))

    def handle(self, *args, **options):
        if options["source"]:
            if options["apply"] and options["check"]:
                raise CommandError("--check writes nothing and --apply writes: choose one.")
            if options["force"] or options["add_new"] or options["clear_cache"]:
                raise CommandError("--force, --add-new and --clear-cache are for the installed dataset, not for --source.")
            if options["source"] == "own":
                self._load_own_places(options)
            else:
                self._load_places(options)
            return
        if options["apply"] or options["file"]:
            raise CommandError("--apply and --file go with --source.")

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
