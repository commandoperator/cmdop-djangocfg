"""The accounts of a store's reviewer: the addresses in TEST_ACCOUNTS__CODES.

    python manage.py review_accounts open      # make them, or switch them on again
    python manage.py review_accounts look      # would each code open its account now? exit code 1 when not
    python manage.py review_accounts reopen    # for a schedule: only make anew what the reviewer deleted
    python manage.py review_accounts off       # the review is over: switch off and end the sessions

`--only 2` takes the second of them. Neither a code nor an address is printed: the output ends in logs and chats, and nobody can guess the address.
A new code is a changed setting and a restart; with a new address restart the workers too, they keep the setting they began with.
"""

from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Open, look at, open again or switch off the accounts of TEST_ACCOUNTS__CODES (a store's reviewer)"

    def add_arguments(self, parser):
        parser.add_argument("action", choices=["open", "look", "reopen", "off"])
        parser.add_argument("--only", type=int, metavar="N", help="Only the Nth account of the setting, from 1")

    def handle(self, *args, **options):
        from ...services import review_accounts as accounts

        emails = accounts.addresses()
        if not emails:
            raise CommandError("TEST_ACCOUNTS__CODES names no account.")
        chosen = list(enumerate(emails, start=1))
        if options["only"] is not None:
            chosen = [pair for pair in chosen if pair[0] == options["only"]]
            if not chosen:
                raise CommandError(f"TEST_ACCOUNTS__CODES names {len(emails)}.")
        act = {"open": accounts.open_account, "reopen": accounts.reopen_account, "off": accounts.switch_off, "look": None}[options["action"]]
        shut = 0
        for place, email in chosen:
            words = [act(email)] if act else []
            if options["action"] != "off":
                reason = accounts.why_not(email)
                shut += reason is not None
                words.append(f"cannot sign in: {reason}" if reason else "its code opens it")
            self.stdout.write(f"account {place}, user {accounts.number(email) or '-'}: {'; '.join(words)}")
        # `reopen` leaves on purpose what was switched off, so only the two that promise a sign-in fail.
        if shut and options["action"] in ("open", "look"):
            raise CommandError(f"{shut} of {len(chosen)} cannot sign in.")
