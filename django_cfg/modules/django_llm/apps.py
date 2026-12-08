"""Django app configuration for the LLM module."""

from django.apps import AppConfig


class DjangoLLMConfig(AppConfig):
    """App config for django_llm.

    Registered as a Django app so its management commands (e.g.
    ``check_llm_balance``, ``llm_purposes``) are discoverable. Its one ORM
    model is the spend ledger ``LLMPurposeSpend`` (``models.py``, label
    ``django_llm``), read by the daily budget.
    """

    default_auto_field = "django.db.models.BigAutoField"
    name = "django_cfg.modules.django_llm"
    verbose_name = "Django LLM"
