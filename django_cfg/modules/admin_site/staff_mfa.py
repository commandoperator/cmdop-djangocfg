"""Second factor for the existing Django Admin password session.

No JWT, new login engine, self-enrollment, or client-controlled challenge ID.
"""
from django.contrib.auth import logout
from django.http import HttpResponseForbidden, HttpResponseNotFound
from django.shortcuts import redirect, render
from django.urls import NoReverseMatch, reverse
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.http import require_http_methods
from django.views.decorators.debug import sensitive_post_parameters

from django_cfg.core.admin_access import get_admin_access


def admin_namespace(request):
    match = getattr(request, "resolver_match", None)
    if match is not None and "admin" in match.app_names:
        return match.namespace
    return "admin"


def admin_url(request, name):
    try:
        return reverse(f"{admin_namespace(request)}:{name}")
    except NoReverseMatch:
        return None


@never_cache
@sensitive_post_parameters("code")
@csrf_protect
@require_http_methods(["GET", "HEAD", "POST"])
def staff_mfa_challenge(request):
    access = get_admin_access()
    if not access.enabled or not access.require_staff_mfa:
        return HttpResponseNotFound("Not found")
    from django_cfg.apps.system.totp.services import TwoFactorSessionService

    if not request.is_secure() or not getattr(request, "_cfg_staff_admin_gate_checked", False):
        return HttpResponseForbidden("A secure staff sign-in is required.")
    if not TwoFactorSessionService._admin_binding(request):
        return render(request, "admin/staff_mfa.html", {
            "unavailable": True, "logout_url": admin_url(request, "logout"),
        }, status=403)
    if TwoFactorSessionService.is_admin_verified(request):
        return redirect(admin_url(request, "index") or "/")
    if not TwoFactorSessionService.admin_mfa_enabled() or TwoFactorSessionService._admin_device(request.user) is None:
        return render(request, "admin/staff_mfa.html", {
            "unavailable": True, "logout_url": admin_url(request, "logout"),
        }, status=403)
    invalid = False
    if request.method == "POST":
        from django.middleware.csrf import rotate_token

        valid = TwoFactorSessionService.verify_admin(
            request, request.POST.get("code", ""),
            is_backup_code=request.POST.get("method") == "backup",
            lifetime_minutes=access.staff_mfa_lifetime_minutes,
        )
        if valid:
            rotate_token(request)
            return redirect(admin_url(request, "index") or "/")
        invalid = True
    from django_cfg.apps.system.accounts.models.settings import TwoFactorSettings
    return render(request, "admin/staff_mfa.html", {
        "invalid": invalid,
        "backup_allowed": TwoFactorSettings.get_settings().allow_backup_codes,
        "logout_url": admin_url(request, "logout"),
    }, status=403 if invalid else 200)


@never_cache
@csrf_protect
@require_http_methods(["POST"])
def staff_mfa_logout(request):
    """Do not render the Admin sidebar/context before the second factor."""
    logout(request)
    return redirect(admin_url(request, "login") or "/")
