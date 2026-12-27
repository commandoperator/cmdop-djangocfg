"""Which accounts got a Google or GitHub sign-in by their address alone, where the provider does not run the mailbox? Reads only."""

from datetime import timedelta

from django.core.management.base import BaseCommand
from django.db.models import F

from django_cfg.apps.system.accounts.models import OAuthConnection
from django_cfg.apps.system.accounts.services.oauth.base import OAuthIdentity
from django_cfg.apps.system.accounts.services.oauth.registry import get_provider


class Command(BaseCommand):
    help = (
        "Until 2.4.270 a verified address was enough to join an account. Lists the connections made to an account that was there before, with an address "
        "of a mailbox that the provider does not run. Most are the owner's own; look at each once. A connection made by hand in the settings looks the same."
    )

    def add_arguments(self, parser):
        parser.add_argument("--ids", action="store_true", help="One line for each: account id, provider, dates. No address is printed.")

    def handle(self, *args, **options):
        joined = OAuthConnection.objects.select_related("user").filter(user__deleted_at=None, connected_at__gt=F("user__date_joined") + timedelta(minutes=5))
        found = []
        for connection in joined.order_by("connected_at").iterator():
            provider = get_provider(connection.provider)
            raw = connection.raw_data if isinstance(connection.raw_data, dict) else {}
            identity = OAuthIdentity(
                provider_user_id=connection.provider_user_id, email=connection.provider_email, email_verified=True, username="", name="", avatar_url="", raw=raw)
            if provider is None or not provider.owns_email(identity):
                found.append(connection)
        counts = {name: sum(one.provider == name for one in found) for name in sorted({one.provider for one in found})}
        self.stdout.write(f"To look at: {len(found)} of {OAuthConnection.objects.count()} connections" + "".join(f", {name} {n}" for name, n in counts.items()))
        if not options["ids"]:
            return
        for one in found:
            differs = "differs" if one.user.email.lower() != one.provider_email.lower() else "is the same"
            used = f"last used {one.last_login_at:%Y-%m-%d}" if one.last_login_at else "not used since"
            self.stdout.write(f"account {one.user_id}  {one.provider}  account since {one.user.date_joined:%Y-%m-%d}  "
                              f"joined {one.connected_at:%Y-%m-%d %H:%M}  {used}  address {differs}")
