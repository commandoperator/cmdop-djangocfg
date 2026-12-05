"""One migration owner for the document knowledge domain."""

from django.apps import AppConfig


class KnowledgeAppConfig(AppConfig):
    name = "django_cfg.apps.tools.knowledge"
    label = "cfg_knowledge"
    verbose_name = "Knowledge base"
    default_auto_field = "django.db.models.BigAutoField"

    def ready(self):
        from . import signals  # noqa: F401 — register commit-only notification
