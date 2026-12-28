"""Where each form stands, for a person, a release and a monitor."""

import json
import time

from django.core.management.base import BaseCommand, CommandError

from django_cfg.modules.django_form_check import runs
from django_cfg.modules.django_form_check.models import FormCheckRun


class Command(BaseCommand):
    help = ("Does each form still bring its lead to a person? Shows the last result and sends nothing. --run sends one marked lead first. "
            "Exit code: 0 green, 1 red or never run, 2 when a way is not proven.")

    def add_arguments(self, parser):
        parser.add_argument("forms", nargs="*", help="Only these.")
        parser.add_argument("--run", action="store_true", help="Send a marked lead and wait for every way.")
        parser.add_argument("--json", action="store_true", help="One JSON list, the same in every project.")
        parser.add_argument("--tick", action="store_true", help="What the schedule does every five minutes, for a scheduler of your own.")

    def handle(self, *args, **options):
        if options["tick"]:
            self.stdout.write(json.dumps(runs.tick()))
            return
        forms = runs.forms()
        if unknown := set(options["forms"]) - {form.name for form in forms}:
            raise CommandError(f"No form check named {', '.join(sorted(unknown))}. There are: {', '.join(form.name for form in forms) or 'none'}")
        forms = [form for form in forms if not options["forms"] or form.name in options["forms"]]
        if not forms:
            raise CommandError("DjangoConfig.form_checks names no form.")
        if options["run"]:
            under_way = [runs.start(form) for form in forms]
            while any(run.state == FormCheckRun.State.OPEN for run in under_way):
                time.sleep(1)
                under_way = [runs.settle(run) for run in under_way]
        found = [one for form in forms for one in runs.standings(form, by_hand=options["run"])]
        self.stdout.write(json.dumps([one.as_dict() for one in found]) if options["json"] else "\n".join(map(str, found)))
        codes = {one.exit_code for one in found}
        if code := 1 if 1 in codes else max(codes):
            raise CommandError("A form does not bring its lead to a person." if code == 1 else "A way is not proven.", returncode=code)
