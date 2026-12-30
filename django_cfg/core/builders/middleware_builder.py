"""
MIDDLEWARE builder for Django-CFG.

Single Responsibility: Build Django MIDDLEWARE list from configuration.
Extracted from original config.py for better maintainability.

Size: ~120 lines (focused on middleware logic)
"""
import logging
from typing import TYPE_CHECKING, List

from ..constants import DEFAULT_MIDDLEWARE

if TYPE_CHECKING:
    from ..base.config_model import DjangoConfig

RELEASE_CONNECTIONS_MIDDLEWARE = 'django_cfg.middleware.release_connections.ReleaseConnectionsMiddleware'
REAL_IP_MIDDLEWARE = 'django_cfg.middleware.real_ip.RealIPMiddleware'
SIGNED_SSR_ORIGIN_MIDDLEWARE = 'django_cfg.middleware.signed_ssr_origin.SignedSSROriginMiddleware'
NOINDEX_MIDDLEWARE = 'django_cfg.core.middleware.noindex.NoIndexMiddleware'
AI_AGENT_POLICY_MIDDLEWARE = 'django_cfg.core.ai_agents.middleware.AIAgentPolicyMiddleware'
CORS_MIDDLEWARE = 'corsheaders.middleware.CorsMiddleware'
ADMIN_ACCESS_MIDDLEWARE = 'django_cfg.middleware.admin_access.AdminAccessMiddleware'
REQUEST_ID_MIDDLEWARE = 'django_cfg.modules.django_logging.middleware.RequestIdMiddleware'
VISITOR_GEO_MIDDLEWARE = 'django_cfg.modules.django_visitor_geo.middleware.VisitorGeoMiddleware'


class MiddlewareBuilder:
    """
    Builds MIDDLEWARE list from DjangoConfig.

    Responsibilities:
    - Add default Django middleware
    - Insert CORS middleware if security domains configured
    - Add feature-specific middleware (accounts, payments)
    - Add custom user middleware
    - Maintain correct middleware ordering

    Example:
        ```python
        builder = MiddlewareBuilder(config)
        middleware = builder.build()
        ```
    """

    def __init__(self, config: "DjangoConfig"):
        """
        Initialize builder with configuration.

        Args:
            config: DjangoConfig instance
        """
        self.config = config

    def build(self) -> List[str]:
        """
        Build complete MIDDLEWARE list.

        Returns:
            List of middleware class paths in correct order

        Example:
            >>> config = DjangoConfig(security_domains=["example.com"])
            >>> builder = MiddlewareBuilder(config)
            >>> middleware = builder.build()
            >>> "corsheaders.middleware.CorsMiddleware" in middleware
            True
        """
        # Outermost: it gives the thread's database connections back after everything else has finished.
        # Real IP comes right after it — fixes REMOTE_ADDR behind proxies.
        middleware = [RELEASE_CONNECTIONS_MIDDLEWARE, REAL_IP_MIDDLEWARE]
        # The authenticated internal SSR Host must be resolved before CSRF,
        # security, site, rate-limiting or absolute URL calculation.
        if self.config.ssr_bridge.enabled:
            middleware.append(SIGNED_SSR_ORIGIN_MIDDLEWARE)

        # Outermost after Real IP, so error responses from inner middleware carry it too
        if not self.config.search_indexing:
            middleware.append(NOINDEX_MIDDLEWARE)

        # Right after Real IP (it reads the real client IP) and before anything
        # that does work for a request that will 404. Only when it can act, so a
        # default project's MIDDLEWARE is unchanged.
        access = self.config.admin_access
        if not access.enabled or access.allowed_networks or access.require_staff_mfa or (
            self.config.is_production and (access.hosts or self.config.operator_access.hosts)
        ):
            middleware.append(ADMIN_ACCESS_MIDDLEWARE)

        # After Real IP (it trusts X-Request-ID by the real peer); every later log line carries the id
        middleware.append(REQUEST_ID_MIDDLEWARE)

        # request.geo (lazy, parses nothing until read). Needs the edge Real IP resolved.
        if self.config.visitor_geo.level != "off":
            middleware.append(VISITOR_GEO_MIDDLEWARE)

        if self.config.form_checks:  # outside CORS and CSRF: their own answers must not carry the mark's "known"
            middleware.append('django_cfg.modules.django_form_check.middleware.FormCheckMiddleware')

        # Default middleware (includes CorsMiddleware)
        middleware.extend(DEFAULT_MIDDLEWARE)

        # AI agent policy (deny mode only): right inside CorsMiddleware, so a 403 for an identified
        # agent still carries CORS headers and a preflight is answered; inside NoIndex too, which
        # merges its noindex with the noai this one sets.
        if self.config.ai_agents.denies:
            cors = CORS_MIDDLEWARE
            at = middleware.index(cors) + 1 if cors in middleware else len(middleware)
            middleware.insert(at, AI_AGENT_POLICY_MIDDLEWARE)

        # Add django-cfg feature-specific middleware
        feature_middleware = self._get_feature_middleware()
        middleware.extend(feature_middleware)

        # Add custom user middleware
        middleware.extend(self.config.custom_middleware)

        # Add connection pool cleanup middleware LAST (if enabled)
        # This ensures connections are returned to pool after ALL other middleware
        if self.config.enable_pool_cleanup:
            middleware.append('django_cfg.middleware.pool_cleanup.ConnectionPoolCleanupMiddleware')

        return middleware

    def _get_feature_middleware(self) -> List[str]:
        """
        Get middleware for enabled django-cfg features.

        Returns:
            List of feature-specific middleware class paths
        """
        middleware = []

        # Timezone middleware — activates request timezone from X-Timezone header
        # and persists it to CustomUser.timezone when it changes.
        # Must run early so all downstream code sees the correct timezone.
        middleware.append(f"django_cfg.middleware.{'' if self.config.save_user_timezone else 'Request'}TimezoneMiddleware")

        # request.client_id from the X-Client-Id header the TS SDK sends (None when absent).
        middleware.append("django_cfg.middleware.ClientIdMiddleware")

        # request.site, only where there is a choice to make
        if len(self.config.sites) > 1:
            middleware.append("django_cfg.middleware.site.SiteMiddleware")

        # Page, campaign and language of the request, for the Notion lead mirror
        if self.config.notion and self.config.notion.enabled:
            middleware.append("django_cfg.modules.django_notion.context.RequestContextMiddleware")

        # X-Realtime-Cid -> the publishing connection, so a socket is not sent its own change
        if self.config.realtime.enabled:
            middleware.append("django_cfg.modules.django_realtime.middleware.RealtimeCidMiddleware")

        # Accounts middleware (user activity tracking)
        # accounts is always enabled - core django-cfg functionality
        middleware.append("django_cfg.middleware.UserActivityMiddleware")

        # django-simple-history: resolves request.user for audit rows
        if self.config.simple_history and self.config.simple_history.enabled:
            middleware.append("simple_history.middleware.HistoryRequestMiddleware")

        # Extension middleware (from extensions/apps/)
        # Extensions define middleware via middleware_classes or get_middleware_classes()
        middleware.extend(self._get_extension_middleware())

        # Installed extensions the config lists: first a start without a needed secret is refused
        if self.config.extensions:
            middleware.append("django_cfg.extensions.runtime.ExtensionSecretsMiddleware")
            for extension in self.config.extensions:
                middleware.extend(extension.middleware())

        # Tailwind CSS middleware (browser reload in development)
        # Note: Must be after middleware that encodes responses (like GZipMiddleware)
        if self.config.debug:
            try:
                import django_browser_reload
                middleware.append("django_browser_reload.middleware.BrowserReloadMiddleware")
            except ImportError:
                # django-browser-reload not installed, skip it
                pass

        # Route debug middleware — logs 404s with partial URL pattern matches
        # Helps diagnose nested DRF router misconfiguration (routes leaked to wrong group)
        if self.config.debug:
            middleware.append("django_cfg.middleware.route_debug.RouteDebugMiddleware")

        return middleware

    def _get_extension_middleware(self) -> List[str]:
        """
        Get middleware from auto-discovered extensions.

        Extensions can define middleware via:
        - middleware_classes field in __cfg__.py
        - Override get_middleware_classes() method

        Returns:
            List of middleware class paths from extensions
        """
        try:
            from django_cfg.extensions import get_extension_loader

            loader = get_extension_loader(base_path=self.config.base_dir)
            return loader.get_middleware()
        except Exception as e:
            # Don't fail if extensions module has issues
            logger = logging.getLogger(__name__)
            logger.debug(f"Extension middleware discovery skipped: {e}")
            return []


# Export builder
__all__ = ["MiddlewareBuilder"]
