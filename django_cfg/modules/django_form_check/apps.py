from django.apps import AppConfig


class DjangoFormCheckConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "django_cfg.modules.django_form_check"
    label = "django_cfg_form_check"
    verbose_name = "Form checks"

    def ready(self) -> None:
        from . import checks  # noqa: F401 - registers them
