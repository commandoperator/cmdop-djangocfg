"""Is everything in place to take money, and does anything wait?"""

from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Check payments: keys, handler, events that failed, subscriptions nobody owns. Exits 1 on a problem."

    def add_arguments(self, parser):
        parser.add_argument("--compare", action="store_true", help="Also do the work of both jobs now: compare everything with the payer, and repair")

    def handle(self, *args, **options):
        from django.core.checks import run_checks
        from django.urls import reverse

        from django_cfg.apps.payments import checks, tasks  # noqa: F401
        from django_cfg.apps.payments.charges.services import paid_but_not_given
        from django_cfg.apps.payments.config import get_installation, get_payments_config
        from django_cfg.apps.payments.contract import FINAL
        from django_cfg.apps.payments.gateway.models import ProviderEvent
        from django_cfg.apps.payments.gateway.payers import get_payer
        from django_cfg.apps.payments.providers.stripe.payer import EVENTS
        from django_cfg.apps.payments.subscriptions.models import Subscription

        config, problems = get_payments_config(), []

        def say(ok: bool, name: str, detail: object) -> None:
            self.stdout.write(f"  {self.style.SUCCESS('ok ') if ok else self.style.ERROR('BAD')} {name}: {detail}")
            if not ok:
                problems.append(name)

        try:
            payer = get_payer()
            say(True, "payer", f"{payer.name}, {payer.environment}; counts here: {config.grant_environment}; our mark: {get_installation()}")
        except Exception as exc:  # noqa: BLE001
            say(False, "payer", exc)
        for problem in run_checks():
            if problem.id in ("django_cfg.E070", "django_cfg.E071", "django_cfg.E073", "django_cfg.W071", "django_cfg.W072"):
                say(False, problem.id, problem.msg)
        say(bool(config.success_url and config.cancel_url), "return addresses", config.success_url or "success_url and cancel_url are needed to sell subscriptions")
        if config.default_provider == "stripe":
            say(bool(config.stripe.webhook_secrets), "webhook secrets", len(config.stripe.webhook_secrets))
            self.stdout.write(f"      Stripe's endpoint: {reverse('cfg_payments:webhook', args=['stripe'])}, with these events: {', '.join(EVENTS)}")

        if options["compare"]:
            self.stdout.write(f"      the ten-minute job: {tasks.sweep()}")
            found = tasks.compare_with_payer()
            say(not any(found.values()), "compared with the payer", found)
        undone = ProviderEvent.objects.filter(processed_at=None)
        last = undone.exclude(error="").order_by("-received_at").values_list("error", flat=True).first()
        say(not undone.exists(), "events not done", f"{undone.count()}{f'; the last error: {last}' if last else ''}")
        lost = Subscription.objects.exclude(status__in=FINAL).filter(account=None)
        say(not lost.exists(), "paid, owner unknown", ", ".join(lost.values_list("external_id", flat=True)) or "none")
        nothing = paid_but_not_given()
        say(not nothing.exists(), "paid, nothing given", ", ".join(str(pk) for pk in nothing.values_list("pk", flat=True)[:20]) or "none")
        if problems:
            raise CommandError(f"Problems: {', '.join(problems)}")
