"""
Code emails to addresses without an account: how many went out today, and open the day again after its limit is reached.

Usage:
    python manage.py new_address_codes                  # show every site
    python manage.py new_address_codes --reset          # the only site
    python manage.py new_address_codes --reset --site shop
"""

from django.core.management.base import BaseCommand, CommandError

from django_cfg.apps.system.accounts.services.registration import (
    new_address_codes_today,
    registration_config,
    reopen_new_address_codes,
)


def _sites() -> list[str]:
    from django_cfg.core.site import sites

    return [site.key for site in sites()] or ["default"]


class Command(BaseCommand):
    help = "Show today's count of sign-in codes to addresses without an account (UTC day); --reset opens the day again"
    requires_system_checks: list[str] = []

    def add_arguments(self, parser):
        parser.add_argument("--reset", action="store_true", help="Start the site's count again. IPs that used up their own share stay limited")
        parser.add_argument("--site", help="Key of one site (default: all; --reset needs it when there are several)")

    def handle(self, *args, **options):
        known, wanted = _sites(), options["site"]
        if wanted and wanted not in known:
            raise CommandError(f"no site {wanted!r}; there are: {', '.join(known)}")
        chosen = [wanted] if wanted else known
        if options["reset"]:
            if len(chosen) > 1:
                raise CommandError(f"name one with --site: {', '.join(known)}")
            self._show(chosen[0], "before")
            reopen_new_address_codes(chosen[0])
        for site in chosen:
            self._show(site, "now")

    def _show(self, site: str, when: str) -> None:
        used, limit = new_address_codes_today(site), registration_config().new_address_codes_per_day
        if used is None:
            raise CommandError("the cache does not answer: nothing is counted, and new addresses get no code")
        if limit is None:
            state = "no limit"
        elif used >= limit:
            state = "STOPPED until tomorrow (UTC)"
        elif used >= limit - limit // 2:
            state = "open to networks that asked for few codes today"
        else:
            state = "open"
        self.stdout.write(f"{site}: {when} {used} of {limit or 'any'} today, {state}")
