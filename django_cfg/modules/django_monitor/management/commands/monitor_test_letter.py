"""One trial letter of the monitor to admin_emails."""

from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Send one trial alert to admin_emails and say whether the mail server took it (alerts_by_email)."

    def handle(self, *args, **options):
        from django_cfg.modules.django_email import DjangoEmailService
        from django_cfg.modules.django_monitor.capture import mail
        from django_cfg.modules.django_monitor.capture.notify import _BatchEntry

        to = mail.recipients()
        if not to:
            raise CommandError("Alerts by mail are off: set alerts_by_email=True and admin_emails.")
        subject, text = mail.letter({"trial": _BatchEntry("LOG_ERROR", "This is a trial letter of django_monitor. Nothing is broken.", "")})
        try:
            DjangoEmailService().send_now(subject, text, to, log_key="monitor_alert")
        except Exception as exc:
            raise CommandError(f"The mail server did not take it: {type(exc).__name__}: {exc}") from exc
        self.stdout.write(self.style.SUCCESS(f"The mail server took the letter for {len(to)} address(es). Look whether it arrived."))
