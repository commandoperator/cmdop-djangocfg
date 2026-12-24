"""Give the money of a one-time payment back."""

from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Refund a one-time payment, fully or in part. Asks before it does."

    def add_arguments(self, parser):
        parser.add_argument("payment_id", help="The payment's id, as the admin shows it")
        parser.add_argument("--amount", type=int, default=None, help="Minor units (cents). Default: all that is left")
        parser.add_argument("--yes", action="store_true", help="Do not ask")

    def handle(self, *args, **options):
        from django.core.exceptions import ValidationError

        from django_cfg.apps.payments.charges.models import Payment
        from django_cfg.apps.payments.charges.services import RefundRefused, refund
        from django_cfg.apps.payments.contract import PayerError

        try:
            payment = Payment.objects.filter(pk=options["payment_id"]).first()
        except ValidationError:
            payment = None
        if payment is None:
            raise CommandError(f"No payment {options['payment_id']}")
        amount = options["amount"] or payment.amount - payment.amount_refunded
        self.stdout.write(f"{payment.environment} payment {payment.pk}: paid {payment.amount}, refunded {payment.amount_refunded} {payment.currency}")
        if not options["yes"] and input(f"Give back {amount} {payment.currency} (minor units)? [y/N] ").strip().lower() != "y":
            self.stdout.write("Nothing was done.")
            return
        try:
            payment = refund(payment, options["amount"])
        except (RefundRefused, PayerError) as exc:
            raise CommandError(str(exc)) from exc
        self.stdout.write(self.style.SUCCESS(f"Refunded in all: {payment.amount_refunded} {payment.currency}; the payment is {payment.status}."))
