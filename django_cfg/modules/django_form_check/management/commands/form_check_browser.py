"""The server's side of the check in a browser. ``form-check-browser.mjs`` calls it; a person need not."""

import json
import sys
import time

from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError

from django_cfg.modules.django_form_check import runs
from django_cfg.modules.django_form_check.models import FormCheckRun


class Command(BaseCommand):
    help = "For the browser tool: begin <form>, sign <run> (the body on stdin), end <run> [--problem TEXT]. Each answers one line of JSON."

    def add_arguments(self, parser):
        parser.add_argument("action", choices=["begin", "sign", "end"])
        parser.add_argument("name", help="begin: the form. sign and end: the run.")
        parser.add_argument("--problem", default="", help="end: what the browser saw go wrong.")

    def handle(self, *args, **options):
        if options["action"] == "begin":
            form = next((form for form in runs.forms() if form.name == options["name"]), None)
            if form is None or not form.page:
                raise CommandError(f"No form check {options['name']!r} with a `page`.")
            run = runs.begin(form)
            self._say(run, page=form.page, url=form.url)
            return
        try:
            run = FormCheckRun.objects.get(pk=options["name"])
        except (FormCheckRun.DoesNotExist, ValidationError) as exc:
            raise CommandError("No such run.") from exc
        if options["action"] == "sign":
            try:
                self.stdout.write(json.dumps(runs.sign(run, sys.stdin.buffer.read())))
            except ValueError as exc:
                raise CommandError(str(exc)) from exc
            return
        run = runs.finish(run, options["problem"])
        while run.state == FormCheckRun.State.OPEN:
            time.sleep(1)
            run = runs.settle(run)
        self._say(run)
        if run.state == FormCheckRun.State.RED:
            raise CommandError("The page does not bring its lead to a person.")
        if run.state == FormCheckRun.State.PARTLY:
            raise CommandError("A way is not proven.", returncode=2)

    def _say(self, run, **more):
        self.stdout.write(json.dumps({"run": str(run.pk), "state": run.state, "step": run.step, "reason": run.reason, **more}))
