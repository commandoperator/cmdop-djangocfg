from django.apps import AppConfig


class GatewayConfig(AppConfig):
    name = "django_cfg.apps.payments.gateway"
    label = "cfg_payments_gateway"
    verbose_name = "Payments: gateway"
    default_auto_field = "django.db.models.BigAutoField"
