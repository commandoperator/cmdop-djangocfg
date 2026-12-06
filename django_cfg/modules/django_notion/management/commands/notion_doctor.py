from django.core.management.base import BaseCommand, CommandError

from django_cfg.modules.django_notion import doctor


class Command(BaseCommand):
    help = "Check the Notion token, access to each target database and the columns (read-only; creates and changes nothing)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--require-read", action="store_true",
            help="Fail if the schema of any configured target cannot be read.",
        )

    def handle(self, *args, **options):
        findings = doctor.run(require_read=options["require_read"])
        styles = {doctor.OK: self.style.SUCCESS, doctor.WARN: self.style.WARNING, doctor.ERROR: self.style.ERROR}
        for f in findings:
            self.stdout.write(styles[f.level](f"[{f.level.upper()}] {f.where}: {f.message}"))
        if any(f.level == doctor.ERROR for f in findings):
            raise CommandError("django_notion: problems found")
