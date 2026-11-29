"""Provision the dedicated private-preview operator without a password."""
from django.core.exceptions import PermissionDenied
from django.core.management.base import BaseCommand, CommandError

from core.preview_admin import ensure_identity


class Command(BaseCommand):
    help = "Create the dedicated preview operator (explicit private dev profile only)"

    def handle(self, *args, **options):
        try:
            ensure_identity()
        except PermissionDenied as exc:
            raise CommandError(str(exc)) from None
        self.stdout.write("Private preview operator is ready; approve a browser request to sign in.")
