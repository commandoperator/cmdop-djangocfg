from django.apps import AppConfig


class ChargesConfig(AppConfig):
    name = "django_cfg.apps.payments.charges"
    label = "cfg_payments_charges"
    verbose_name = "Payments: charges"
    default_auto_field = "django.db.models.BigAutoField"
