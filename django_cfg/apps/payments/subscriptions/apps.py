from django.apps import AppConfig


class SubscriptionsConfig(AppConfig):
    name = "django_cfg.apps.payments.subscriptions"
    label = "cfg_payments_subscriptions"
    verbose_name = "Payments: subscriptions"
    default_auto_field = "django.db.models.BigAutoField"
