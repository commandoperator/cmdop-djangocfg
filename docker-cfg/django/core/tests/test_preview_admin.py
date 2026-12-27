"""Actual CustomUser/session/approval regressions in an isolated test database."""
from datetime import timedelta
from io import StringIO
from types import SimpleNamespace
from unittest.mock import patch

from django.conf import settings
from django.contrib.auth import BACKEND_SESSION_KEY, SESSION_KEY as AUTH_USER_KEY, get_user_model
from django.core.exceptions import ImproperlyConfigured, PermissionDenied
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import Client, SimpleTestCase, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from core import preview_admin as preview
from core.models import PreviewAdminRequest
from core.preview_admin_config import configured
from django_cfg.apps.system.accounts.services import fixed_codes
from django_cfg.apps.system.accounts.services.otp_service import verify

BACKENDS = [*settings.AUTHENTICATION_BACKENDS, preview.BACKEND]


class PreviewConfigurationTests(SimpleTestCase):
    def config(self, **kwargs):
        values = dict(is_development=True, debug=True, is_production=False,
                      is_test=False, secret_key="synthetic-test-fixture-" * 4, api_url="http://localhost:29203",
                      site_url="http://localhost:29200")
        values.update(kwargs)
        return SimpleNamespace(**values)

    def test_disabled_by_default(self):
        with patch.dict("os.environ", {}, clear=True):
            self.assertFalse(configured(self.config()))

    def test_explicit_local_development(self):
        with patch.dict("os.environ", {"DJANGOCFG_PRIVATE_PREVIEW_ADMIN": "1", "IS_DEV": "true"}, clear=True):
            self.assertTrue(configured(self.config()))
            for change in (
                {"is_production": True}, {"is_development": False}, {"debug": False},
                {"is_test": True}, {"api_url": "https://public.example"},
                {"site_url": "http://localhost@public.example"},
            ):
                with self.subTest(change=change), self.assertRaises(ImproperlyConfigured):
                    configured(self.config(**change))

    def test_conflicting_process_mode_refused(self):
        for flag in ("IS_PROD", "IS_TEST"):
            with patch.dict("os.environ", {"DJANGOCFG_PRIVATE_PREVIEW_ADMIN": "1",
                            "IS_DEV": "true", flag: "true"}, clear=True):
                with self.assertRaises(ImproperlyConfigured):
                    configured(self.config())


@override_settings(DEBUG=True, PRIVATE_PREVIEW_ADMIN_ENABLED=True,
                   AUTHENTICATION_BACKENDS=BACKENDS,
                   ALLOWED_HOSTS=["localhost", "testserver"])
class PreviewAdminTests(TestCase):
    def setUp(self):
        self.User = get_user_model()
        self.path = reverse("preview-admin-login")
        self.client = Client(HTTP_HOST="localhost")

    def issue(self, client=None):
        c = client or self.client
        response = c.post(self.path, {"action": "request"})
        self.assertRedirects(response, self.path, fetch_redirect_response=False)
        return c.session[preview.SESSION_KEY]

    def finish(self, client=None, **extra):
        return (client or self.client).post(self.path, {"action": "finish", **extra})

    def approve(self, request_id):
        call_command("preview_admin", "approve", request_id, stdout=StringIO())

    def test_normal_admin_remains_authenticated(self):
        response = self.client.get(reverse("admin:index"))
        self.assertEqual(response.status_code, 302)
        self.assertIn(reverse("admin:login"), response.url)

    def test_disabled_profile_and_old_package_fail_closed(self):
        with override_settings(PRIVATE_PREVIEW_ADMIN_ENABLED=False):
            self.assertEqual(self.client.get(self.path).status_code, 404)
            with self.assertRaises(CommandError):
                call_command("create_default_admin", stdout=StringIO())
        with patch.object(verify, "PRIVILEGED_OTP_BYPASS_BLOCKED", False):
            self.assertEqual(self.client.get(self.path).status_code, 404)
            with self.assertRaises(CommandError):
                self.approve("0" * 32)
        self.assertFalse(self.User.objects.filter(is_superuser=True).exists())

    def test_debug_off_refused(self):
        with override_settings(DEBUG=False):
            self.assertEqual(self.client.get(self.path).status_code, 404)

    def test_unapproved_and_forged_headers_cannot_login(self):
        ident = self.issue()
        self.assertEqual(self.finish(request_id=ident, is_superuser="true",
                                     email="admin@example.invalid").status_code, 403)
        response = self.client.post(self.path, {"action": "finish"},
                                    HTTP_X_CMDOP_USER="owner", HTTP_X_CMDOP_AUTHORIZED="1",
                                    HTTP_X_FORWARDED_FOR="127.0.0.1")
        self.assertEqual(response.status_code, 403)
        self.assertNotIn(AUTH_USER_KEY, self.client.session)
        self.assertFalse(self.User.objects.filter(is_superuser=True).exists())

    def test_csrf_required(self):
        c = Client(enforce_csrf_checks=True, HTTP_HOST="localhost")
        self.assertEqual(c.post(self.path, {"action": "request"}).status_code, 403)
        self.assertEqual(c.get(self.path).status_code, 200)
        token = c.cookies[settings.CSRF_COOKIE_NAME].value
        self.assertEqual(c.post(self.path, {"action": "request", "csrfmiddlewaretoken": token}).status_code, 302)
        ident = c.session[preview.SESSION_KEY]
        self.approve(ident)
        self.assertEqual(c.post(self.path, {"action": "finish"}).status_code, 403)
        self.assertEqual(c.post(self.path, {"action": "finish", "csrfmiddlewaretoken": token}).status_code, 302)

    def test_exact_one_time_browser_bound_login(self):
        original = self.User.objects.create_superuser(email="existing@example.invalid", username="existing-admin", password=None)
        ident = self.issue()
        browser_key = self.client.session.session_key
        # Request id is a public correlation value, not a bearer credential.
        other = Client(HTTP_HOST="localhost")
        self.approve(ident)
        self.assertEqual(self.finish(other, request_id=ident).status_code, 403)
        self.assertNotIn(AUTH_USER_KEY, other.session)
        row = PreviewAdminRequest.objects.get(pk=ident)
        user = row.approved_user
        self.assertTrue(preview.valid_identity(user))
        self.assertNotEqual(user.pk, original.pk)
        self.assertFalse(user.has_usable_password())
        self.assertFalse(user.is_test_account)
        response = self.finish(email=original.email, user_id=original.pk)
        self.assertRedirects(response, reverse("admin:index"), fetch_redirect_response=False)
        self.assertEqual(str(user.pk), self.client.session[AUTH_USER_KEY])
        self.assertEqual(self.client.session[BACKEND_SESSION_KEY], preview.BACKEND)
        self.assertNotEqual(self.client.session.session_key, browser_key)
        self.assertIsNotNone(PreviewAdminRequest.objects.get(pk=ident).consumed_at)
        self.assertNotIn(preview.SESSION_PROOF, self.client.session)
        self.assertLessEqual(self.client.session.get_expiry_age(), 15 * 60)
        with self.assertRaises(CommandError):
            self.approve(ident)
        # This actual request restores the authenticated user via Django middleware.
        self.assertRedirects(self.client.get(self.path), reverse("admin:index"), fetch_redirect_response=False)
        self.client.logout()
        self.assertEqual(self.finish(request_id=ident).status_code, 403)

    def test_expired_request_not_approved_or_consumed(self):
        ident = self.issue()
        PreviewAdminRequest.objects.filter(pk=ident).update(expires_at=timezone.now() - timedelta(seconds=1))
        with self.assertRaises(CommandError):
            self.approve(ident)
        self.assertEqual(self.finish().status_code, 403)
        ident2 = self.issue()
        self.approve(ident2)
        PreviewAdminRequest.objects.filter(pk=ident2).update(expires_at=timezone.now() - timedelta(seconds=1))
        self.assertEqual(self.finish().status_code, 403)

    def test_reuse_identity_and_revoke(self):
        ident = self.issue()
        self.approve(ident)
        self.assertEqual(self.finish().status_code, 302)
        user_id = self.client.session[AUTH_USER_KEY]
        old = self.User.objects.get(pk=user_id).password
        second = Client(HTTP_HOST="localhost")
        self.approve(self.issue(second))
        self.assertEqual(self.finish(second).status_code, 302)
        self.assertEqual(second.session[AUTH_USER_KEY], user_id)
        call_command("preview_admin", "revoke", stdout=StringIO())
        self.assertNotEqual(self.User.objects.get(pk=user_id).password, old)
        self.assertEqual(PreviewAdminRequest.objects.count(), 0)
        for c in (self.client, second):
            response = c.get(self.path)
            self.assertEqual(response.status_code, 200)
            self.assertNotIn(AUTH_USER_KEY, c.session)

    def test_collision_never_elevated(self):
        user = self.User.objects.create_user(username=preview.USERNAME, email="regular@example.invalid", password=None)
        ident = self.issue()
        with self.assertRaises(CommandError):
            self.approve(ident)
        user.refresh_from_db()
        self.assertFalse(user.is_staff)
        self.assertFalse(user.is_superuser)
        self.assertEqual(self.finish().status_code, 403)

    def test_existing_regular_session_not_replaced(self):
        user = self.User.objects.create_user(username="regular", email="regular@example.invalid", password=None)
        self.client.force_login(user, backend="django.contrib.auth.backends.ModelBackend")
        self.assertEqual(self.client.get(self.path).status_code, 403)
        self.assertEqual(self.client.post(self.path, {"action":"request"}).status_code, 403)

    def test_disabled_profile_denies_existing_preview_session(self):
        ident = self.issue()
        self.approve(ident)
        self.assertEqual(self.finish().status_code, 302)
        with override_settings(PRIVATE_PREVIEW_ADMIN_ENABLED=False):
            response = self.client.get(reverse("admin:index"))
            self.assertEqual(response.status_code, 302)
            self.assertIn(reverse("admin:login"), response.url)

    def test_no_cache_and_request_not_reissued(self):
        ident = self.issue()
        self.assertEqual(self.issue(), ident)
        response = self.client.get(self.path)
        self.assertContains(response, ident)
        self.assertNotContains(response, self.client.session[preview.SESSION_PROOF])
        self.assertIn("no-store", response.headers["Cache-Control"])


class PrivilegedOTPBoundaryTests(TestCase):
    def setUp(self):
        self.User = get_user_model()

    def test_unknown_email_never_selects_admin(self):
        self.User.objects.create_superuser(email="staff@example.invalid", username="staff", password=None)
        with patch.object(verify, "get_current_config", return_value=SimpleNamespace(is_development=True)):
            self.assertIsNone(verify._try_dev_bypass("absent@example.invalid", None))

    def test_staff_superuser_inactive_deleted_never_get_convenience_otp(self):
        cases = [
            {"is_staff": True}, {"is_superuser": True}, {"is_staff": True, "is_superuser": True},
            {"is_active": False}, {"deleted_at": timezone.now()},
        ]
        everybody_has_a_code = SimpleNamespace(test_accounts=SimpleNamespace(code_for=lambda email: "1234"))
        with patch.object(verify, "get_current_config", return_value=SimpleNamespace(is_development=True)):
            for i, flags in enumerate(cases):
                email = "boundary%d@example.invalid" % i
                with self.subTest(flags=flags):
                    user = self.User.objects.create_user(username="boundary%d" % i, email=email, password=None,
                                                         is_test_account=True, **flags)
                    self.assertIsNone(verify._try_dev_bypass(email, None))
                    with patch.object(fixed_codes, "get_current_config", return_value=everybody_has_a_code):
                        self.assertIsNone(fixed_codes.fixed_code(user))

    def test_regular_development_convenience_still_exact(self):
        user = self.User.objects.create_user(email="regular@example.invalid", username="regular", password=None)
        with patch.object(verify, "get_current_config", return_value=SimpleNamespace(is_development=True)), \
                patch.object(verify.DjangoTelegram, "send_info"):
            self.assertEqual(verify._try_dev_bypass(user.email, None), user)
