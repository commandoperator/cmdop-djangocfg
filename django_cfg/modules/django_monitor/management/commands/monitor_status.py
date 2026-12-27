"""
monitor_status — show monitor alerting state and event log location.

Usage:
    python manage.py monitor_status
"""

from django_cfg.management.utils import SafeCommand


class Command(SafeCommand):
    command_name = "monitor_status"
    help = "Show django_monitor alerting state and event log location"

    def handle(self, *args, **options):
        from pathlib import Path

        from django_cfg.modules.django_monitor.capture import mail
        from django_cfg.modules.django_monitor.capture.notify import _by_telegram


        self.stdout.write(self.style.SUCCESS("Status: ENABLED (zero-config)"))
        alerts = "on (TelegramConfig set)" if _by_telegram() else "off (no TelegramConfig)"
        self.stdout.write(f"  Telegram alerts : {alerts}")
        to = mail.recipients()
        if to:
            counted = "for the whole project" if mail.shared() else "FOR EACH PROCESS: no Redis that answers"
            self.stdout.write(f"  Alerts by mail  : on, {len(to)} address(es), at most {mail.LETTERS_PER_HOUR} letters an hour, counted {counted}")
        else:
            self.stdout.write("  Alerts by mail  : off (alerts_by_email is not set, or admin_emails is empty)")

        from django_cfg.core.utils.runtime_paths import resolve_monitor_log_dir

        from django_cfg.modules.django_monitor.limits import dropped_counts

        dropped = dropped_counts()
        self.stdout.write(
            f"  Dropped (ceiling): {dropped['last_minute']} in the last minute, {dropped['total']} in 7 days"
        )

        log_dir = resolve_monitor_log_dir()
        if log_dir is None:
            self.stdout.write("  Event log       : stdout only (no writable directory; set logging.dir or DJANGO_CFG_LOG_DIR)")
            return
        log_path = Path(log_dir) / "djangocfg" / "monitor.log"
        self.stdout.write(f"  Event log       : {log_path}")
        if log_path.exists():
            with log_path.open("rb") as f:
                lines = sum(1 for _ in f)
            self.stdout.write(f"  Today           : {lines} event(s), {log_path.stat().st_size / 1024:.1f} KB")
        else:
            self.stdout.write("  Today           : no events yet")
