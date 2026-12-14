from django.apps import AppConfig


class RefreshedConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "django_cfg.apps.system.refreshed"
    label = "django_cfg_refreshed"
    verbose_name = "Refreshed data"
