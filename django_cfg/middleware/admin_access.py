"""Answer 404 for the admin surface when it is closed to the caller.

Two cases, both silent (404, never 403: do not reveal that the route exists):

- `admin_access.enabled` is False: nothing under the admin prefix is served,
  even if a project still hard-codes `path("admin/", ...)`.
- `admin_access.allowed_networks` is set: only those networks get through.

Defence in depth. The primary control belongs at the proxy (Traefik,
Cloudflare). The caller IP is `REMOTE_ADDR`, which `RealIPMiddleware` rewrites
from CF-Connecting-IP / X-Forwarded-For; those headers are only trustworthy
when the app is reachable through the proxy alone.

The builder adds this middleware only when it can act, so a default project's
MIDDLEWARE is unchanged.
"""

from __future__ import annotations

import ipaddress
from typing import Callable, Optional

from django.http import Http404, HttpRequest, HttpResponse, HttpResponseForbidden, HttpResponseRedirect

from django_cfg.core.admin_access import get_admin_access, is_admin_path, is_guarded_path
from django_cfg.core.operator_access import (
    allows_host, is_operator_path, operator_hosts, operator_not_found, use_host_guard,
)
from django_cfg.core.state.registry import get_current_config


def client_ip(request: HttpRequest):
    """`REMOTE_ADDR` as an address object (IPv4-mapped IPv6 unwrapped), or None."""
    raw = request.META.get("REMOTE_ADDR", "")
    try:
        ip = ipaddress.ip_address(raw.strip())
    except ValueError:
        return None
    return ip.ipv4_mapped or ip if ip.version == 6 else ip


class AdminAccessMiddleware:
    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]):
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        access = get_admin_access()
        if (not access.enabled or access.allowed_networks) and is_guarded_path(request.path):
            if not access.enabled or not self._allowed(request, access.networks):
                raise Http404
        config = get_current_config()
        if use_host_guard(config):
            hosts = operator_hosts(config)
            if is_guarded_path(request.path):
                hosts = access.hosts or hosts
            elif not is_operator_path(request.path):
                hosts = ()
            if not allows_host(request, hosts):
                return operator_not_found()
        return self.get_response(request)

    def process_view(self, request, view_func, view_args, view_kwargs):
        """Strict staff MFA after SessionMiddleware/AuthenticationMiddleware.

        Guard resolved AdminSite views as well as the mounted prefix, including
        hand-mounted and alternate namespaces. Preserve the separate legacy
        API/customer 2FA contract. The primary host guard remains outermost.
        """
        access = get_admin_access()
        if not access.require_staff_mfa:
            return None
        match = getattr(request, "resolver_match", None)
        resolved_admin = match is not None and "admin" in match.app_names
        # Dashboard views are also staff Django-session pages, not the
        # independently authenticated framework API or customer JWT contract.
        from django.urls import get_script_prefix
        dashboard_prefix = get_script_prefix().rstrip("/") + "/cfg/admin/dashboard/"
        dashboard = (request.path.rstrip("/") + "/").startswith(dashboard_prefix)
        if not resolved_admin and not is_admin_path(request.path) and not dashboard:
            return None
        config = get_current_config()
        if not access.enabled or (access.allowed_networks and not self._allowed(request, access.networks)):
            return operator_not_found()
        if use_host_guard(config) and not allows_host(request, access.hosts or operator_hosts(config)):
            return operator_not_found()

        from django.contrib.admin import AdminSite
        from django.utils.cache import add_never_cache_headers
        from django_cfg.apps.system.totp.services import TwoFactorSessionService
        from django_cfg.modules.admin_site.staff_mfa import admin_url, staff_mfa_challenge, staff_mfa_logout

        def refused():
            response = HttpResponseForbidden("Staff second-factor verification required.")
            add_never_cache_headers(response)
            return response

        def redirect_to(name):
            target = admin_url(request, name)
            if not target:
                return refused()
            response = HttpResponseRedirect(target)
            add_never_cache_headers(response)
            return response

        if not request.is_secure():
            return refused()
        request._cfg_staff_admin_gate_checked = True
        # Only the actual AdminSite login/logout methods and the known native
        # challenge callable are exceptions, never arbitrary URL spellings.
        callback = getattr(view_func, "__wrapped__", view_func)
        site = getattr(view_func, "admin_site", None) or getattr(view_func, "__self__", None)
        login = isinstance(site, AdminSite) and match is not None and match.url_name == "login" and (
            view_func == site.login or callback == site.login
        )
        logout = isinstance(site, AdminSite) and match is not None and match.url_name == "logout" and callback == site.logout
        if view_func is staff_mfa_challenge and resolved_admin:
            return None
        user = getattr(request, "user", None)
        if user is None or not user.is_authenticated:
            if dashboard:
                return operator_not_found()
            if login:
                return None
            return redirect_to("login") if request.method in ("GET", "HEAD") else refused()
        if logout:
            return staff_mfa_logout(request)
        if not user.is_active or not user.is_staff:
            if dashboard:
                return operator_not_found()
            # Stock login can authenticate a different staff principal.
            return None if login else refused()
        if not TwoFactorSessionService.is_admin_verified(request):
            if request.method not in ("GET", "HEAD"):
                return refused()
            return redirect_to("staff_mfa")
        request._cfg_staff_admin_verified = True
        return None

    @staticmethod
    def _allowed(request: HttpRequest, networks) -> bool:
        ip = client_ip(request)
        return ip is not None and any(ip in network for network in networks)
