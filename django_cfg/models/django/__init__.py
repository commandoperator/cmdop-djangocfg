"""
Django-specific configuration models for django_cfg.

Django integrations and extensions.
"""

from .analytics import AnalyticsConfig
from .chat import AttachmentsConfig, ChatConfig, ChatDictationConfig, ChatHandoffConfig, ChatProviderConfig, ChatSpendConfig, ChatSpendRate, ChatVisitorSpendConfig
from .knowledge import KnowledgeBindingConfig, KnowledgeConfig, KnowledgeEmbeddingConfig
from .axes import AxesConfig
from .constance import ConstanceConfig, ConstanceField
from .currency import CurrencyConfig
from .django_rq import DjangoRQConfig, RQQueueConfig
from .environment import EnvironmentConfig
from .geo import GeoConfig, GeoNames, Nominatim, OwnPlace, Photon, PublicNominatim
from .indexnow import IndexNowConfig, IndexNowSite
from .openapi import OpenAPIClientConfig
from .payments import PaymentsConfig
from .rq_health import QueueHealthThresholds, RQHealthConfig

__all__ = [
    "EnvironmentConfig",
    "ConstanceConfig",
    "ConstanceField",
    "CurrencyConfig",
    "DjangoRQConfig",
    "RQQueueConfig",
    "RQHealthConfig",
    "QueueHealthThresholds",
    "GeoConfig",
    "GeoNames",
    "Nominatim",
    "OwnPlace",
    "Photon",
    "PublicNominatim",
    "IndexNowConfig", "IndexNowSite",
    "OpenAPIClientConfig",
    "PaymentsConfig",
    "AxesConfig",
    "AnalyticsConfig",
    "AttachmentsConfig",
    "ChatConfig", "ChatHandoffConfig", "ChatProviderConfig", "ChatSpendConfig", "ChatSpendRate", "ChatVisitorSpendConfig", "KnowledgeConfig", "KnowledgeBindingConfig", "KnowledgeEmbeddingConfig",
]
