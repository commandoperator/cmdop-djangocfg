"""Which model does which job, at what price, under which data rules, and why.

    python manage.py llm_tasks             # with this project's overrides (DJANGO_LLM_TASKS)
    python manage.py llm_tasks --markdown  # the table that stands in @docs/model-choice.md
"""

from django.core.management.base import BaseCommand

from django_cfg.modules.django_llm.catalog.prices import CHECKED
from django_cfg.modules.django_llm.catalog.table import COLUMNS, markdown, rows


class Command(BaseCommand):
    help = "List the LLM tasks: models, prices, data rules, the date and proof of the choice, and overrides"
    requires_system_checks = []

    def add_arguments(self, parser):
        parser.add_argument("--markdown", action="store_true", help="Write the table as Markdown")

    def handle(self, *args, **options):
        if options["markdown"]:
            self.stdout.write(markdown(), ending="")
            return
        self.stdout.write(f"Prices of {CHECKED}.")
        for task, *cells in rows():
            self.stdout.write(f"\n{task}")
            for name, cell in zip(COLUMNS[1:], cells):
                self.stdout.write(f"  {name + ':':<34}{cell}")
