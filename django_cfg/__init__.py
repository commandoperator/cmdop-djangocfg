"""
Django-CFG: Developer-First Django Configuration with Pydantic v2

A revolutionary Django configuration system that provides type-safe, intelligent,
and zero-boilerplate configuration management through Pydantic v2 models.

Key Features:
- 90% reduction in settings.py boilerplate
- 100% type safety with Pydantic v2 models
- Environment-aware smart defaults
- Seamless third-party integrations
- Zero raw dictionary usage

Example:
    ```python
    from django_cfg import DjangoConfig, DatabaseConfig

    class MyConfig(DjangoConfig):
        project_name: str = "My Project"
        databases: dict[str, DatabaseConfig] = {
            "default": DatabaseConfig(
                engine="django.db.backends.postgresql",
                name="${DATABASE_URL:mydb}",
            )
        }

    config = MyConfig()
    ```
"""

# Version information
__version__ = "2.4.301"
__license__ = "MIT"

__author__ = "django-cfg"

import os as _os
import time as _time
from typing import TYPE_CHECKING as _TYPE_CHECKING

#: When this process began to load django-cfg (`core.integration.timing` counts the start of the server from here).
_IMPORTED_AT = _time.time()

if _os.environ.get("DJANGO_CFG_DEBUG_WARNINGS", "").lower() in ("1", "true", "yes"):  # early, before the imports that warn
    from .core.debug import setup_warnings_debug as _setup_warnings_debug

    _setup_warnings_debug()

if _TYPE_CHECKING:
    from ._facade import *  # noqa: F403


def __getattr__(name: str):
    from ._lazy import resolve

    return resolve(__name__, name)


# ---------------------------------------------------------------------------
# Explicit __all__
# ---------------------------------------------------------------------------
__all__ = [
    # metadata
    "LIB_NAME", "LIB_SITE_URL", "LIB_HEALTH_URL",
    # core
    "DjangoConfig", "StartupInfoMode", "set_current_config",
    "add_django_cfg_urls", "get_django_cfg_urls_info", "extension_urlpatterns", "admin_urlpatterns",
    "DjangoCfgException", "ConfigurationError", "ValidationError",
    "DatabaseError", "CacheError", "EnvironmentError",
    "get_media_url", "build_media_url", "build_api_url", "get_api_url",
    # infrastructure
    "DatabaseConfig", "CacheConfig", "SecurityConfig", "LoggingConfig",
    # API
    "DRFConfig", "SpectacularConfig", "SwaggerUISettings", "RedocUISettings",
    "JWTConfig", "AppleMapsConfig", "GitHubOAuthConfig", "GoogleOAuthConfig", "OAuthConfig", "LimitsConfig",
    "ApiKeys", "EgressConfig", "LLMGovernanceConfig", "TwoFactorConfig", "AccountEmailsConfig", "RegistrationConfig", "TestAccountsConfig",
    # Django models
    "EnvironmentConfig", "AxesConfig",
    "Extension", "ExtensionRoute", "ExtensionSecret",
    "DjangoRQConfig", "RQQueueConfig", "RQScheduleConfig",
    "RQHealthConfig", "QueueHealthThresholds",
    "DjangoLoggingConfig",
    "CurrencyConfig", "PaymentsConfig", "StripeConfig", "AdminAccessConfig", "OperatorAccessConfig", "AIAgentPolicy", "EdgeConfig", "VisitorGeoConfig", "GeoOverride", "RealtimeConfig", "GeoConfig", "GeoNames", "OwnPlace", "PublicNominatim", "Nominatim", "Photon", "IndexNowConfig", "IndexNowSite", "Site", "SiteConfig", "site_for", "site_key", "sites", "AnalyticsConfig", "AttachmentsConfig", "ChatConfig", "ChatDictationConfig", "ChatHandoffConfig", "ChatProviderConfig", "ChatSpendConfig", "ChatSpendRate", "ChatVisitorSpendConfig", "KnowledgeConfig", "KnowledgeBindingConfig", "KnowledgeEmbeddingConfig", "SimpleHistoryConfig",
    "ConstanceConfig", "ConstanceField", "StorageConfig", "FileCleanupConfig", "CDNPurgeConfig", "S3StorageConfig", "OpenAPIClientConfig",
    "EmailConfig", "TelegramConfig", "NotionConfig", "NotionTarget", "NotionLead", "LeadReceiver", "FormCheck", "FrontendErrorsConfig",
    # middleware (lazy — DRF reads settings at import time)
    "DefaultPagination", "LargePagination", "SmallPagination", "NoPagination",
    # utils & testing
    "check_python_version", "SmartTestRunner", "FastTestRunner",
    # services
    "DjangoEmailService", "send_email", "get_admin_emails",
    "send_admin_email", "send_admin_notification",
    "DjangoTelegram", "send_telegram_message", "send_telegram_photo",
    # admin
    "AdminConfig", "FieldConfig", "FieldsetConfig", "ActionConfig", "WidgetRegistry",
    "Icons", "IconCategories",
    # openapi client
    "OpenAPIGroupConfig", "OpenAPIConfig",
    # admin site
    "AdminSiteConfig", "AdminSidebar",
    "NavigationItem", "NavigationSection", "NavigationItemType", "SiteDropdownItem",
    # dashboard
    "DashboardConfig", "DashboardTab",
    # optional: import-export (lazy — imports Django admin models)
    "ImportForm", "ExportForm", "SelectableFieldsExportForm",
    "ImportExportMixin", "ImportExportModelAdmin",
    "ExportMixin", "ImportMixin", "BaseResource",
    "DjangoMCPModuleConfig", "MCPConfigBuilder", "MCPProfile",
    "MCP_ALL_TOOLS", "MCP_PUBLIC_TOOLS",
    "MCPIntrospectionConfig", "MCPAppMCPConfig", "MCPModelMCPConfig",
    "MCPCommandMCPConfig", "MCPRedactionConfig",
]
