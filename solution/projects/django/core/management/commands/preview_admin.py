from django.core.exceptions import PermissionDenied
from django.core.management.base import BaseCommand, CommandError

from core.preview_admin import approve, revoke


class Command(BaseCommand):
    help = "Approve a browser-bound private development admin request, or revoke preview sessions"

    def add_arguments(self, parser):
        sub = parser.add_subparsers(dest="action", required=True)
        sub.add_parser("approve").add_argument("request_id")
        sub.add_parser("revoke")

    def handle(self, *args, **options):
        try:
            if options["action"] == "approve":
                approve(options["request_id"])
                self.stdout.write("Approved. Continue in the requesting browser.")
            else:
                revoke()
                self.stdout.write("Preview requests and sessions revoked.")
        except PermissionDenied as exc:
            raise CommandError(str(exc)) from None
