from django.apps import AppConfig


class DjangoLeadsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "django_cfg.modules.django_leads"
    label = "django_cfg_leads"
    verbose_name = "Lead delivery"

    def ready(self) -> None:
        from . import checks  # noqa: F401 - registers them
