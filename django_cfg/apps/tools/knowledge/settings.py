"""Read the typed framework configuration; missing/disabled stays off."""

from django_cfg.models.django.knowledge import KnowledgeConfig


def knowledge_config() -> KnowledgeConfig:
    from django_cfg.modules.base import BaseCfgModule

    found = BaseCfgModule()._get_config_key("knowledge_base", None)
    return found if isinstance(found, KnowledgeConfig) else KnowledgeConfig(enabled=False)
