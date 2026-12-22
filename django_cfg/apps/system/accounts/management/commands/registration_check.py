"""Who counts as an account under closed registration.

    python manage.py registration_check          # counts
    python manage.py registration_check --list   # and the addresses closed registration will not admit
"""

from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "Show the registration mode and the user rows nobody ever proved; run it before registration mode='closed'"

    def add_arguments(self, parser):
        parser.add_argument("--list", action="store_true", help="Also print the addresses")

    def handle(self, *args, **options):
        from ...models import CustomUser
        from ...services.registration import may_register, registration_config, unproven_users

        config = registration_config()
        total = CustomUser.objects.filter(deleted_at__isnull=True).count()
        emails = list(unproven_users().order_by("date_joined").values_list("email", flat=True))
        self.stdout.write(f"registration: {config.mode}")
        self.stdout.write(f"accounts: {total - len(emails)}")
        self.stdout.write(f"never proved: {len(emails)}  (no verified email, sign-in, password, provider, role, or admin who made them)")
        if not emails:
            return
        self.stdout.write(
            "With mode='closed' these get no code unless invited. A row your own code created for a real person is among "
            "them: set is_email_verified on it, or put the address in registration.invited.")
        if options["list"]:
            closed = config.mode == "closed"
            for email in emails:
                self.stdout.write(f"  {email}{'  (invited)' if closed and may_register(email) else ''}")
