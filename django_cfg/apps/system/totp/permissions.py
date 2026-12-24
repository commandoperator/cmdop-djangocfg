"""Keep strict staff factors outside the ordinary account credential API."""

from rest_framework.permissions import BasePermission, SAFE_METHODS

from django_cfg.core.admin_access import get_admin_access


def operator_managed(user) -> bool:
    """Strict Admin staff get their factor from an authorized operator, never by themselves."""
    access = get_admin_access()
    return bool(access.enabled and access.require_staff_mfa and (user.is_staff or user.is_superuser))


class ManagedStaffFactors(BasePermission):
    """Strict Admin operators enroll/recover through a trusted operator flow.

    A password-derived account JWT must not be able to create the second
    factor that subsequently elevates that same password in Django Admin.
    Ordinary account behavior and read-only device/status queries are unchanged.
    """

    message = "Staff verification factors are managed by an authorized operator."

    def has_permission(self, request, view):
        return request.method in SAFE_METHODS or not operator_managed(request.user)


class NotAFixedCodeAccount(BasePermission):
    """An account with a fixed sign-in code is used by several people: an authenticator of one would keep the others out."""

    message = "This account signs in with a fixed code and cannot have an authenticator."

    def has_permission(self, request, view):
        from django_cfg.apps.system.accounts.services.fixed_codes import fixed_code

        return fixed_code(request.user) is None
