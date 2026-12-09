"""System checks for `config.admin_access`.

django_cfg.W011  Production with a public, unguarded admin at default
                 `/admin/`. Private host/CIDR guarded admins may keep the
                 default path.
django_cfg.W012  `admin_access` asks for something the URLconf does not do (a
                 custom path, or enabled=False) while the admin is still
                 mounted elsewhere, typically a hard-coded
                 `path("admin/", admin.site.urls)`. Setting the env var alone
                 would otherwise look like a fix and change nothing.

Both are warnings: existing projects keep starting unchanged. A private
host/network guard is an acceptable security boundary for the default path.
"""

from __future__ import annotations

from django.core.checks import Error, Tags, Warning, register
from django.conf import settings
from django.urls import NoReverseMatch, reverse
from django.urls import get_script_prefix

from django_cfg.core.admin_access import get_admin_access, get_mounted_admin_prefix
from django_cfg.core.operator_access import operator_hosts, use_host_guard
from django_cfg.models.django.admin_access import DEFAULT_ADMIN_PATH

_WIRING_HINT = (
    "In urls.py replace `path(\"admin/\", admin.site.urls)` with "
    "`*admin_urlpatterns()` (from django_cfg import admin_urlpatterns)."
)


@register(Tags.security)
def check_admin_access(app_configs, **kwargs):
    from django_cfg.core.state.registry import get_current_config

    config = get_current_config()
    if config is None:
        return []

    access = get_admin_access()
    mounted = get_mounted_admin_prefix()
    mounted_path = mounted[len(get_script_prefix()):] if mounted else None
    problems = []

    if access.enabled and access.require_staff_mfa:
        policy = getattr(config, "two_factor", None)
        if not policy or not policy.enabled or not policy.allow_totp:
            problems.append(Error(
                "Strict staff Admin MFA needs enabled TOTP configuration.",
                id="django_cfg.E014",
            ))
        required = (
            "django_cfg.middleware.admin_access.AdminAccessMiddleware",
            "django.contrib.sessions.middleware.SessionMiddleware",
            "django.contrib.auth.middleware.AuthenticationMiddleware",
            "django.middleware.csrf.CsrfViewMiddleware",
        )
        if not all(name in settings.MIDDLEWARE for name in required):
            problems.append(Error(
                "Strict staff Admin MFA needs the standard AdminAccess, session, authentication and CSRF middleware.",
                id="django_cfg.E015",
            ))
        if settings.SESSION_ENGINE not in {
            "django.contrib.sessions.backends.db", "django.contrib.sessions.backends.cached_db",
            "django.contrib.sessions.backends.cache", "django.contrib.sessions.backends.file",
        }:
            problems.append(Error(
                "Strict staff Admin MFA requires server-side Django sessions.",
                id="django_cfg.E016",
            ))
        try:
            reverse("admin:staff_mfa")
        except NoReverseMatch:
            problems.append(Error(
                "Mount the Django-CFG AdminSite with its staff-mfa challenge.",
                id="django_cfg.E017",
            ))

    # What actually answers requests wins over what the config says. A disabled
    # admin is 404ed by AdminAccessMiddleware even if a route is still mounted.
    effective = mounted_path if mounted_path is not None else access.path

    # These checks share one definition of an exposed admin. The private
    # Host/CIDR guard is stronger than an obscure URL: a guarded deployment
    # may intentionally keep /admin/, as the common security Practice allows.
    unguarded = (
        access.enabled and use_host_guard(config)
        and not (access.hosts or access.allowed_networks or operator_hosts(config))
    )
    if unguarded and not config.debug and effective == DEFAULT_ADMIN_PATH:
        problems.append(Warning(
            "The public Django admin is served at the default /admin/ without a private host or network guard.",
            hint=(
                "Restrict it with admin_access.hosts, operator_access.hosts or "
                "admin_access.allowed_networks; or move it with admin_access.path "
                "(env ADMIN_ACCESS__PATH) and mount the matching URL. " + _WIRING_HINT
            ),
            id="django_cfg.W011",
        ))

    if unguarded:
        problems.append(Warning(
            "The Django admin has no private host or network allowlist in production.",
            hint="Set admin_access.hosts, operator_access.hosts or admin_access.allowed_networks.",
            id="django_cfg.W013",
        ))

    # Only an explicit request counts: the default config leaves a hand-mounted
    # admin alone, so existing projects see no new noise.
    if mounted_path is not None and (
        not access.enabled or (not access.is_default_path and mounted_path != access.path)
    ):
        wanted = "disabled" if not access.enabled else f"at /{access.path}"
        problems.append(
            Warning(
                f"admin_access wants the admin {wanted}, but it is mounted at /{mounted_path}.",
                hint=_WIRING_HINT,
                id="django_cfg.W012",
            )
        )

    return problems
