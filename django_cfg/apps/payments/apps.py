from django.apps import AppConfig


class PaymentsAppConfig(AppConfig):
    """The umbrella: addresses, admin and checks. It has no models."""

    name = "django_cfg.apps.payments"
    label = "cfg_payments"
    verbose_name = "Payments"

    def ready(self) -> None:
        from . import checks  # noqa: F401  registers the system checks

