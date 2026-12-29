"""Every name that `django_cfg` exports, imported at once and in this order. `django_cfg/__init__.py` loads this file when the first of
them is asked for, so `django_cfg.modules.<x>` can be used by a small process without Django. Add a name here and in `django_cfg.__all__`.
"""

from .core.debug import setup_warnings_debug
from .core.integration.timing import get_django_timer, start_django_timer

# Library metadata
from .config import LIB_HEALTH_URL, LIB_NAME, LIB_SITE_URL

# ---------------------------------------------------------------------------
# [GROUP 1] Core configuration & integration
# ---------------------------------------------------------------------------
from .core.admin_access import admin_urlpatterns
from .core.config import DjangoConfig, StartupInfoMode, set_current_config
from .core.exceptions import (
    CacheError,
    ConfigurationError,
    DatabaseError,
    DjangoCfgException,
    EnvironmentError,
    ValidationError,
)
from .core.integration import add_django_cfg_urls, extension_urlpatterns, get_django_cfg_urls_info
from .core.site import Site, SiteConfig, site_for, site_key, sites
from .core.utils.url_helpers import build_api_url, build_media_url, get_api_url, get_media_url
from .icons import IconCategories, Icons
from .models.api.account_emails import AccountEmailsConfig
from .models.api.registration import RegistrationConfig
from .models.api.fixed_codes import TestAccountsConfig

# ---------------------------------------------------------------------------
# [GROUP 3] API models
# ---------------------------------------------------------------------------
from .models.api.drf import DRFConfig, RedocUISettings, SpectacularConfig, SwaggerUISettings
from .models.api.jwt import JWTConfig
from .models.api.keys import ApiKeys
from .models.infrastructure.egress import EgressConfig
from .models.django.llm import LLMGovernanceConfig
from .models.api.limits import LimitsConfig
from .models.api.apple_maps import AppleMapsConfig
from .models.api.oauth import GitHubOAuthConfig, GoogleOAuthConfig, OAuthConfig
from .models.api.twofactor import TwoFactorConfig
from .models.django.admin_access import AdminAccessConfig
from .models.django.operator_access import OperatorAccessConfig
from .models.django.ai_agents import AIAgentPolicy
from .models.django.edge import EdgeConfig
from .models.django.visitor_geo import GeoOverride, VisitorGeoConfig
from .models.django.realtime import RealtimeConfig
from .models.django.analytics import AnalyticsConfig
from .models.django.axes import AxesConfig
from .models.django.chat import AttachmentsConfig, ChatConfig, ChatDictationConfig, ChatHandoffConfig, ChatProviderConfig, ChatSpendConfig, ChatSpendRate, ChatVisitorSpendConfig
from .models.django.knowledge import KnowledgeBindingConfig, KnowledgeConfig, KnowledgeEmbeddingConfig
from .models.django.constance import ConstanceConfig, ConstanceField
from .models.django.currency import CurrencyConfig
from .models.django.django_rq import DjangoRQConfig, RQQueueConfig, RQScheduleConfig

# ---------------------------------------------------------------------------
# [GROUP 4] Django models
# ---------------------------------------------------------------------------
from .models.django.environment import EnvironmentConfig
from .models.django.extension import Extension, ExtensionRoute, ExtensionSecret
from .models.django.geo import GeoConfig, GeoNames, Nominatim, OwnPlace, Photon, PublicNominatim
from .models.django.indexnow import IndexNowConfig, IndexNowSite
from .models.django.openapi import OpenAPIClientConfig
from .models.django.payments import PaymentsConfig, StripeConfig
from .models.django.rq_health import QueueHealthThresholds, RQHealthConfig
from .models.django.simple_history import SimpleHistoryConfig
from .models.django.storage import CDNPurgeConfig, FileCleanupConfig, StorageConfig
from .models.django.storage_backend import S3StorageConfig
from .models.infrastructure.cache import CacheConfig

# ---------------------------------------------------------------------------
# [GROUP 2] Infrastructure models
# ---------------------------------------------------------------------------
from .models.infrastructure.database import DatabaseConfig
from .models.infrastructure.logging import LoggingConfig
from .models.infrastructure.security import SecurityConfig
from .models.services import EmailConfig, TelegramConfig

# ---------------------------------------------------------------------------
# [GROUP 8] Admin modules
# ---------------------------------------------------------------------------
from .modules.django_admin import (
    ActionConfig,
    AdminConfig,
    FieldConfig,
    FieldsetConfig,
    WidgetRegistry,
)

# ---------------------------------------------------------------------------
# [GROUP 7] Services
# ---------------------------------------------------------------------------
from .modules.django_email import (
    DjangoEmailService,
    get_admin_emails,
    send_admin_email,
    send_admin_notification,
    send_email,
)

# ---------------------------------------------------------------------------
# [GROUP 9] OpenAPI client
# ---------------------------------------------------------------------------
from .modules.django_generator.openapi.pipeline.config import OpenAPIConfig, OpenAPIGroupConfig
from .modules.django_logging.__cfg__ import DjangoLoggingConfig
from .modules.django_form_check.__cfg__ import FormCheck
from .modules.django_leads.__cfg__ import LeadReceiver
from .modules.django_notion import NotionConfig, NotionLead, NotionTarget
from .core.base.config_model import FrontendErrorsConfig
from .modules.django_telegram import (
    DjangoTelegram,
    send_telegram_message,
    send_telegram_photo,
)

# ---------------------------------------------------------------------------
# [GROUP 5] Middleware & routing
# These modules require Django settings at import time (DRF reads REST_FRAMEWORK,
# axes reads AXES_ENABLED). They remain lazy — resolved via __getattr__ below.
# ---------------------------------------------------------------------------
# ---------------------------------------------------------------------------
# [GROUP 6] Utilities & testing
# ---------------------------------------------------------------------------
from .testing.runners import FastTestRunner, SmartTestRunner

# ---------------------------------------------------------------------------
# Admin site: branding, sidebar navigation, header links (DjangoConfig.admin_site)
# ---------------------------------------------------------------------------
from .modules.admin_site.models.config import AdminSidebar, AdminSiteConfig
from .modules.admin_site.models.dropdown import SiteDropdownItem
from .modules.admin_site.models.navigation import (
    NavigationItem,
    NavigationItemType,
    NavigationSection,
)

# ---------------------------------------------------------------------------
# Dashboard tabs (always available — no optional deps)
# ---------------------------------------------------------------------------
from .modules.django_dashboard.models import DashboardConfig, DashboardTab

# ---------------------------------------------------------------------------
# [OPTIONAL] Django import-export  (requires: django-import-export)
# NOTE: imports Django models (AppRegistryNotReady if done before django.setup()),
# so these remain lazy — accessed via __getattr__ below.
# ---------------------------------------------------------------------------

# ---------------------------------------------------------------------------
# [OPTIONAL] MCP (Model Context Protocol for AI agents)
# ---------------------------------------------------------------------------
try:
    from .modules.django_mcp import (
        ALL_TOOLS as MCP_ALL_TOOLS,
    )
    from .modules.django_mcp import (
        PUBLIC_TOOLS as MCP_PUBLIC_TOOLS,
    )
    from .modules.django_mcp import (
        AppMCPConfig as MCPAppMCPConfig,
    )
    from .modules.django_mcp import (
        CommandMCPConfig as MCPCommandMCPConfig,
    )
    from .modules.django_mcp import (
        DjangoMCPModuleConfig,
        MCPConfigBuilder,
        MCPProfile,
    )
    from .modules.django_mcp import (
        IntrospectionConfig as MCPIntrospectionConfig,
    )
    from .modules.django_mcp import (
        ModelMCPConfig as MCPModelMCPConfig,
    )
    from .modules.django_mcp import (
        RedactionConfig as MCPRedactionConfig,
    )
except ImportError:
    DjangoMCPModuleConfig = None  # type: ignore[assignment]
    MCPConfigBuilder = None  # type: ignore[assignment]
    MCPProfile = None  # type: ignore[assignment]
    MCP_ALL_TOOLS = None  # type: ignore[assignment]
    MCP_PUBLIC_TOOLS = None  # type: ignore[assignment]
    MCPIntrospectionConfig = None  # type: ignore[assignment]
    MCPAppMCPConfig = None  # type: ignore[assignment]
    MCPModelMCPConfig = None  # type: ignore[assignment]
    MCPCommandMCPConfig = None  # type: ignore[assignment]
    MCPRedactionConfig = None  # type: ignore[assignment]

# ---------------------------------------------------------------------------
# Lazy imports — these modules read Django settings at import time
# (DRF reads REST_FRAMEWORK, import_export imports admin models).
# They are resolved on first access via __getattr__.
# ---------------------------------------------------------------------------
_LAZY_IMPORTS: dict[str, tuple[str, str]] = {
    # Pagination (DRF reads REST_FRAMEWORK at class definition time)
    "DefaultPagination": ("django_cfg.middleware.pagination", "DefaultPagination"),
    "LargePagination": ("django_cfg.middleware.pagination", "LargePagination"),
    "SmallPagination": ("django_cfg.middleware.pagination", "SmallPagination"),
    "NoPagination": ("django_cfg.middleware.pagination", "NoPagination"),
    # Utils
    "check_python_version": ("django_cfg.utils.version_check", "check_python_version"),
    # Import-export (imports django.contrib.admin.models → AppRegistryNotReady)
    "ImportForm": ("django_cfg.modules.django_import_export", "ImportForm"),
    "ExportForm": ("django_cfg.modules.django_import_export", "ExportForm"),
    "SelectableFieldsExportForm": ("django_cfg.modules.django_import_export", "SelectableFieldsExportForm"),
    "ImportExportMixin": ("django_cfg.modules.django_import_export", "ImportExportMixin"),
    "ImportExportModelAdmin": ("django_cfg.modules.django_import_export", "ImportExportModelAdmin"),
    "ExportMixin": ("django_cfg.modules.django_import_export", "ExportMixin"),
    "ImportMixin": ("django_cfg.modules.django_import_export", "ImportMixin"),
    "BaseResource": ("django_cfg.modules.django_import_export", "BaseResource"),
}


def __getattr__(name: str):
    if name in _LAZY_IMPORTS:
        module_path, class_name = _LAZY_IMPORTS[name]
        import importlib
        module = importlib.import_module(module_path)
        return getattr(module, class_name)
    raise AttributeError(name)
