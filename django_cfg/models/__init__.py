"""
Configuration models for django_cfg.

All models are built using Pydantic v2 for complete type safety and validation.
Following CRITICAL_REQUIREMENTS.md - no raw Dict/Any usage, everything is properly typed.

Organized by category:
- base/ - Base classes and foundations
- infrastructure/ - Core infrastructure (database, cache, logging, security)
- api/ - API, authentication, and documentation
- django/ - Django-specific configurations
- services/ - External services (email, telegram)
- tasks/ - Task/worker configurations

Note: Extension configs are handled in extensions/apps/<name>/__cfg__.py
"""

# Base classes
# External modules (imported from other locations)
from ..modules.admin_site.models.config import AdminSidebar, AdminSiteConfig

# API & Authentication
from .api.config import APIConfig
from .api.cors import CORSConfig
from .api.drf.config import DRFConfig
from .api.drf.redoc import RedocUISettings
from .api.drf.spectacular import SpectacularConfig
from .api.drf.swagger import SwaggerUISettings
from .api.jwt import JWTConfig
from .api.keys import ApiKeys
from .infrastructure.egress import EgressConfig
from .django.llm import LLMGovernanceConfig
from .api.limits import LimitsConfig
from .api.apple_maps import AppleMapsConfig
from .api.oauth import GitHubOAuthConfig, GoogleOAuthConfig, OAuthConfig
from .api.twofactor import TwoFactorConfig
from .api.account_emails import AccountEmailsConfig
from .api.registration import RegistrationConfig
from .api.fixed_codes import TestAccountsConfig
from .base.config import BaseConfig, BaseSettings
from .base.module import BaseCfgAutoModule

# Django-specific
from .django.axes import AxesConfig
from .django.constance import ConstanceConfig, ConstanceField
from .django.currency import CurrencyConfig
from .django.payments import PaymentsConfig
from .django.admin_access import AdminAccessConfig
from .django.operator_access import OperatorAccessConfig
from .django.ai_agents import AIAgentPolicy
from .django.edge import EdgeConfig
from .django.visitor_geo import GeoOverride, VisitorGeoConfig
from .django.realtime import RealtimeConfig
from .django.django_rq import DjangoRQConfig, RQQueueConfig
from .django.storage import FileCleanupConfig, StorageConfig
from .django.storage_backend import S3StorageConfig
from .django.environment import EnvironmentConfig
from .django.geo import GeoConfig, GeoNames, Nominatim, OwnPlace, Photon, PublicNominatim
from .django.indexnow import IndexNowConfig, IndexNowSite
from .django.analytics import AnalyticsConfig
from .django.chat import AttachmentsConfig, ChatConfig, ChatDictationConfig, ChatHandoffConfig, ChatProviderConfig, ChatSpendConfig, ChatSpendRate, ChatVisitorSpendConfig
from .django.knowledge import KnowledgeBindingConfig, KnowledgeConfig, KnowledgeEmbeddingConfig
from .django.openapi import OpenAPIClientConfig
from .django.simple_history import SimpleHistoryConfig
from .infrastructure.cache import CacheConfig

# Infrastructure
from .infrastructure.database import DatabaseConfig
from .infrastructure.logging import LoggingConfig
from .infrastructure.security import SecurityConfig

from .services.base import ServiceConfig

# Services
from .services.email import EmailConfig
from .services.telegram import TelegramConfig

__all__ = [
    # Base
    "BaseConfig",
    "BaseSettings",
    "BaseCfgAutoModule",
    # Infrastructure
    "CacheConfig",
    "DatabaseConfig",
    "LoggingConfig",
    "SecurityConfig",
    # API
    "APIConfig",
    "ApiKeys",
    "EgressConfig",
    "LLMGovernanceConfig",
    "JWTConfig",
    "CORSConfig",
    "LimitsConfig",
    "DRFConfig",
    "SpectacularConfig",
    "SwaggerUISettings",
    "RedocUISettings",
    # Django
    "EnvironmentConfig",
    "ConstanceConfig",
    "ConstanceField",
    "CurrencyConfig",
    "PaymentsConfig",
    "AdminAccessConfig",
    "OperatorAccessConfig",
    "AIAgentPolicy",
    "EdgeConfig",
    "GeoOverride",
    "VisitorGeoConfig",
    "RealtimeConfig",
    "DjangoRQConfig",
    "RQQueueConfig",
    "GeoConfig",
    "GeoNames",
    "Nominatim",
    "OwnPlace",
    "Photon",
    "PublicNominatim",
    "IndexNowConfig", "IndexNowSite",
    "AnalyticsConfig",
    "AttachmentsConfig",
    "ChatConfig", "ChatHandoffConfig", "ChatProviderConfig", "ChatSpendConfig", "ChatSpendRate", "ChatVisitorSpendConfig", "KnowledgeConfig", "KnowledgeBindingConfig", "KnowledgeEmbeddingConfig",
    "SimpleHistoryConfig",
    "StorageConfig",
    "FileCleanupConfig",
    "S3StorageConfig",
    "OpenAPIClientConfig",
    "AdminSiteConfig",
    "AdminSidebar",
    "AxesConfig",
    # Services
    "EmailConfig",
    "TelegramConfig",
    "ServiceConfig",
    # OAuth
    "GitHubOAuthConfig",
    "GoogleOAuthConfig",
    "AppleMapsConfig",
    "OAuthConfig",
    # 2FA
    "TwoFactorConfig",
    "AccountEmailsConfig",
    "RegistrationConfig",
    "TestAccountsConfig",
]
