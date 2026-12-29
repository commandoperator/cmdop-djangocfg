"""The queue to the outside map, by hand."""

from django.core.management.base import BaseCommand
from django.db.models import Count


class Command(BaseCommand):
    help = "How many addresses wait for the outside map and what it has answered. --work asks it for the next ones, --prune deletes old answers."

    def add_arguments(self, parser):
        parser.add_argument("--work", action="store_true", help="One short run of the queue, at the pace of the map; for a project without RQ, each 15 seconds")
        parser.add_argument("--prune", type=int, metavar="DAYS", help="Delete the answers that nobody has needed for so many days")

    def handle(self, *args, **options):
        from django_cfg.apps.tools.geo.models import MapAnswer, MapRequest
        from django_cfg.apps.tools.geo.services import locating, map_pace

        if options["prune"] is not None:
            self.stdout.write(f"{locating.prune(options['prune'])} rows deleted.")
        if options["work"]:
            self.stdout.write(f"{locating.work_off()['settled']} addresses settled.")
        if why := map_pace.why_off(job=True):
            self.stdout.write(f"Jobs do not ask the map: {why}.")
        self.stdout.write(f"{MapRequest.objects.filter(is_open=True).count()} addresses wait.")
        for row in MapAnswer.objects.order_by().values("status").annotate(rows=Count("id")).order_by("status"):
            self.stdout.write(f"{row['rows']} answers: {row['status']}")
