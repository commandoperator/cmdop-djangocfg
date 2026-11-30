"""Owner-approved passwordless Django admin for the private sample only.

No user selection from HTTP, no static password, no trusted caller header.
The existing Django session and CustomUser are the authentication authority.
"""
from datetime import timedelta
import re
import secrets

from django.conf import settings
from django.contrib.auth import get_user_model, login
from django.contrib.auth.backends import ModelBackend
from django.core.exceptions import PermissionDenied
from django.db import transaction
from django.http import Http404, HttpResponseForbidden
from django.shortcuts import redirect, render
from django.utils import timezone
from django.utils.crypto import constant_time_compare, salted_hmac
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.http import require_http_methods

from .models import PreviewAdminRequest

BACKEND = "core.preview_admin.PreviewAdminBackend"
USERNAME = "cmdop-preview-admin"
EMAIL_PATTERN = re.compile(r"preview-admin-[0-9a-f]{32}@djangocfg[.]invalid")
REQUEST_PATTERN = re.compile(r"[0-9a-f]{32}")
SESSION_KEY = "private_preview_admin_request"
SESSION_PROOF = "private_preview_admin_proof"
REQUEST_LIFETIME = timedelta(minutes=2)
SESSION_LIFETIME = timedelta(minutes=15)
MAX_PENDING = 64


def enabled():
    if not (settings.DEBUG and getattr(settings, "PRIVATE_PREVIEW_ADMIN_ENABLED", False)):
        return False
    # Never activate on an older wheel whose ordinary dev OTP can select
    # an unrelated superuser. Capability belongs to the actual installed code.
    from django_cfg.apps.system.accounts.services.otp_service import verify
    return getattr(verify, "PRIVILEGED_OTP_BYPASS_BLOCKED", False) is True


def valid_identity(user):
    return bool(user and user.username == USERNAME
                and EMAIL_PATTERN.fullmatch(user.email)
                and user.is_active and user.is_staff and user.is_superuser
                and not user.is_test_account and user.deleted_at is None
                and not user.has_usable_password())


class PreviewAdminBackend(ModelBackend):
    """Restore only the dedicated approved session; no credential authentication."""

    def authenticate(self, request, **kwargs):
        return None

    def get_user(self, user_id):
        if not enabled():
            return None
        user = super().get_user(user_id)
        return user if valid_identity(user) else None


def ensure_identity():
    if not enabled():
        raise PermissionDenied("Private preview admin is unavailable")
    User = get_user_model()
    with transaction.atomic():
        user = User.objects.select_for_update().filter(username=USERNAME).first()
        if user is None:
            user = User.objects.create_superuser(
                username=USERNAME,
                email="preview-admin-" + secrets.token_hex(16) + "@djangocfg.invalid",
                password=None, is_test_account=False,
            )
        # An existing ordinary account is never silently elevated.
        if not valid_identity(user):
            raise PermissionDenied("Reserved preview identity conflicts with an existing account")
        return user


def digest(proof):
    return salted_hmac("core.private_preview_admin.browser", proof, algorithm="sha256").hexdigest()


def approve(request_id):
    if not enabled() or not isinstance(request_id, str) or not REQUEST_PATTERN.fullmatch(request_id):
        raise PermissionDenied("Invalid or unavailable preview approval")
    with transaction.atomic():
        row = PreviewAdminRequest.objects.select_for_update().filter(
            pk=request_id, expires_at__gt=timezone.now(), consumed_at__isnull=True,
            approved_user__isnull=True,
        ).first()
        if row is None:
            raise PermissionDenied("Preview request expired, already used, or unknown")
        row.approved_user = ensure_identity()
        row.save(update_fields=["approved_user"])
    return True


def revoke():
    """Rotate only the dedicated account's unusable hash to revoke its sessions."""
    if not enabled():
        raise PermissionDenied("Private preview admin is unavailable")
    User = get_user_model()
    with transaction.atomic():
        user = User.objects.select_for_update().filter(username=USERNAME).first()
        if user is not None:
            if not valid_identity(user):
                raise PermissionDenied("Reserved preview identity conflict")
            user.set_unusable_password()
            user.save(update_fields=["password"])
        PreviewAdminRequest.objects.all().delete()


def browser_request(request, *, lock=False):
    ident = request.session.get(SESSION_KEY)
    proof = request.session.get(SESSION_PROOF)
    if not isinstance(ident, str) or not isinstance(proof, str):
        return None
    qs = PreviewAdminRequest.objects
    if lock:
        qs = qs.select_for_update()
    row = qs.filter(pk=ident, expires_at__gt=timezone.now(),
                    consumed_at__isnull=True).first()
    if row is None or not constant_time_compare(row.browser_digest, digest(proof)):
        return None
    return row


@never_cache
@csrf_protect
@require_http_methods(["GET", "POST"])
def preview_login(request):
    if not enabled():
        raise Http404
    if request.user.is_authenticated:
        if request.user.is_staff:
            return redirect("admin:index")
        return HttpResponseForbidden("Sign out before requesting operator access.")
    if request.method == "POST":
        action = request.POST.get("action")
        if action == "request":
            if browser_request(request) is None:
                now = timezone.now()
                PreviewAdminRequest.objects.filter(expires_at__lte=now).delete()
                if PreviewAdminRequest.objects.filter(expires_at__gt=now).count() >= MAX_PENDING:
                    return HttpResponseForbidden("Too many pending preview requests.")
                # A new server-side nonce and rotated session defeat fixation.
                request.session.cycle_key()
                ident, proof = secrets.token_hex(16), secrets.token_hex(32)
                PreviewAdminRequest.objects.create(
                    id=ident, browser_digest=digest(proof), expires_at=now + REQUEST_LIFETIME,
                )
                request.session[SESSION_KEY] = ident
                request.session[SESSION_PROOF] = proof
            return redirect("preview-admin-login")
        if action == "finish":
            with transaction.atomic():
                row = browser_request(request, lock=True)
                if row is None or not valid_identity(row.approved_user):
                    return HttpResponseForbidden("Request is not approved or has expired.")
                now = timezone.now()
                if PreviewAdminRequest.objects.filter(
                    pk=row.pk, expires_at__gt=now, consumed_at__isnull=True,
                    approved_user_id=row.approved_user_id,
                ).update(consumed_at=now) != 1:
                    return HttpResponseForbidden("Request is not approved or has expired.")
                # No caller-supplied user ID. Only the approved, dedicated user.
                request.session.pop(SESSION_KEY, None)
                request.session.pop(SESSION_PROOF, None)
                login(request, row.approved_user, backend=BACKEND)
                request.session.set_expiry(timezone.now() + SESSION_LIFETIME)
            return redirect("admin:index")
        return HttpResponseForbidden("Unknown preview action.")
    row = browser_request(request)
    return render(request, "core/preview_admin.html", {"approval": row})
