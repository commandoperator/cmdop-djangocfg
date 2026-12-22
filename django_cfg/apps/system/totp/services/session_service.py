"""Two-factor authentication session service."""
import json
import logging
from datetime import timedelta
from typing import Optional

from django.conf import settings
from django.contrib.auth import BACKEND_SESSION_KEY, HASH_SESSION_KEY, SESSION_KEY, get_user_model
from django.db import transaction
from django.http import HttpRequest
from django.utils import timezone
from django.utils.crypto import constant_time_compare, salted_hmac

from ..models import DeviceStatus, SessionStatus, TOTPDevice, TwoFactorSession
from .backup_service import BackupCodeService
from .totp_service import TOTPService

logger = logging.getLogger(__name__)

User = get_user_model()


class TwoFactorSessionService:
    """
    Manage 2FA verification sessions during authentication flow.

    Sessions are created after primary authentication (OTP/password)
    and track the 2FA verification state.
    """

    SESSION_LIFETIME = timedelta(minutes=5)
    VERIFIED_LIFETIME = timedelta(hours=24)
    #: `TwoFactorSession.purpose` of a sign-in that waits for the setup of a second factor.
    SETUP = "setup"
    SETUP_MINUTES = 15

    @classmethod
    def create_session(
        cls,
        user: User,
        request: Optional[HttpRequest] = None,
        lifetime_minutes: Optional[int] = None,
    ) -> TwoFactorSession:
        """
        Create pending 2FA session after primary auth.

        Args:
            user: User who completed primary authentication
            request: HTTP request for context (IP, user agent)
            lifetime_minutes: Session validity in minutes (default: 5)

        Returns:
            Created TwoFactorSession instance
        """
        lifetime = lifetime_minutes or 5

        session = TwoFactorSession.create_for_user(
            user=user,
            request=request,
            lifetime_minutes=lifetime,
        )

        logger.info("Created a 2FA challenge valid for %s minutes", lifetime)
        return session

    @classmethod
    def create_setup_session(cls, user: User, request: Optional[HttpRequest] = None) -> TwoFactorSession:
        """A proven first factor of a person who must set up a second one. Good for that setup and nothing else."""
        TwoFactorSession.objects.filter(user=user, purpose=cls.SETUP, status=SessionStatus.PENDING).update(
            status=SessionStatus.EXPIRED
        )
        session = TwoFactorSession.create_for_user(user=user, request=request, lifetime_minutes=cls.SETUP_MINUTES)
        session.purpose = cls.SETUP
        session.save(update_fields=["purpose"])
        return session

    @classmethod
    def lock_setup_session(cls, session_id) -> Optional[TwoFactorSession]:
        """The setup session, locked for the caller's transaction, or None when there is no such one."""
        return TwoFactorSession.objects.select_for_update().filter(pk=session_id, purpose=cls.SETUP).first()

    @classmethod
    @transaction.atomic
    def verify_session(
        cls,
        session: TwoFactorSession,
        code: str,
        is_backup_code: bool = False,
    ) -> bool:
        """
        Verify 2FA code for session.

        Validates code against user's primary device or backup codes.
        Marks session as verified on success.

        A session is a one-time challenge: only a PENDING session can be
        verified. Re-verifying a VERIFIED, FAILED or EXPIRED session returns
        False without checking the code, so a completed challenge can never
        be used to mint tokens again.

        The decision is taken on the session row re-loaded with
        ``select_for_update()``, so concurrent requests for the same session
        are serialized and at most one of them succeeds. The caller's
        ``session`` instance is updated with the resulting state.

        Args:
            session: 2FA session to verify
            code: TOTP code or backup code
            is_backup_code: Whether code is a backup code

        Returns:
            True if verification successful
        """
        try:
            locked = TwoFactorSession.objects.select_for_update().get(pk=session.pk, purpose="account")
        except TwoFactorSession.DoesNotExist:
            logger.warning("Attempted verification of missing session")
            return False

        try:
            return cls._verify_locked_session(locked, code, is_backup_code)
        finally:
            # Reflect the authoritative state on the caller's instance.
            session.status = locked.status
            session.attempts = locked.attempts
            session.verified_at = locked.verified_at
            session.expires_at = locked.expires_at

    @classmethod
    def _verify_locked_session(
        cls,
        session: TwoFactorSession,
        code: str,
        is_backup_code: bool,
    ) -> bool:
        """Verify ``code`` against a session row locked by the caller."""
        # A challenge is consumed once. Status is checked first and nothing is
        # written for a non-pending session: expiring or counting an attempt
        # on a VERIFIED row would revoke the user's verification.
        if session.status != SessionStatus.PENDING:
            logger.warning("Rejected verification of a %s challenge", session.status)
            return False

        if session.is_expired:
            session.mark_expired()
            logger.warning("Attempted verification of expired session")
            return False

        if session.is_locked:
            logger.warning("Attempted verification of locked session")
            return False

        # Verify code
        is_valid = False

        if is_backup_code:
            # Verify with backup code (consumed at most once)
            is_valid = BackupCodeService.verify_code(session.user, code)
            if is_valid:
                logger.info("2FA challenge verified with backup code")
        else:
            # Verify with TOTP device
            device = TOTPService.get_primary_device(session.user)
            if not device:
                logger.error("No primary TOTP device found")
                session.record_attempt()
                return False

            is_valid = TOTPService.verify_code(device, code)
            if is_valid:
                logger.info("2FA challenge verified with TOTP device")

        # Update session
        if is_valid:
            session.mark_verified()
            return True

        # Failed verification
        session.record_attempt()
        logger.warning(
            "Failed 2FA verification. "
            f"Attempts: {session.attempts}/{session.max_attempts}"
        )
        return False

    @classmethod
    def get_session(cls, session_id: str) -> Optional[TwoFactorSession]:
        """
        Get 2FA session by ID.

        Args:
            session_id: UUID of session

        Returns:
            TwoFactorSession instance or None
        """
        try:
            return TwoFactorSession.objects.get(id=session_id, purpose="account")
        except TwoFactorSession.DoesNotExist:
            return None

    @classmethod
    def is_verified(
        cls,
        user: User,
        request: Optional[HttpRequest] = None,
    ) -> bool:
        """
        Check if current request has valid 2FA verification.

        Used by middleware and decorators to enforce 2FA.

        Args:
            user: User to check verification for
            request: HTTP request (optional, for session tracking)

        Returns:
            True if 2FA verified within validity period
        """
        if not user.is_authenticated:
            return False

        # Check if user has 2FA enabled
        if not TOTPService.has_active_device(user):
            return True  # 2FA not enabled, allow access

        # Check for recent verified session
        cutoff = timezone.now() - cls.VERIFIED_LIFETIME

        return TwoFactorSession.objects.filter(
            user=user,
            purpose="account",
            status=SessionStatus.VERIFIED,
            verified_at__gte=cutoff,
        ).exists()

    @classmethod
    def is_recently_verified(
        cls,
        user: User,
        max_age_hours: int = 1,
    ) -> bool:
        """
        Check if user has recent 2FA verification.

        Args:
            user: User to check
            max_age_hours: Maximum age of verification in hours

        Returns:
            True if verified within max_age_hours
        """
        if not user.is_authenticated:
            return False

        if not TOTPService.has_active_device(user):
            return True  # 2FA not enabled

        cutoff = timezone.now() - timedelta(hours=max_age_hours)

        return TwoFactorSession.objects.filter(
            user=user,
            purpose="account",
            status=SessionStatus.VERIFIED,
            verified_at__gte=cutoff,
        ).exists()

    @staticmethod
    def _admin_binding(request, user=None):
        """Only a real server-side authenticated Django session is eligible."""
        if settings.SESSION_ENGINE not in {
            "django.contrib.sessions.backends.db",
            "django.contrib.sessions.backends.cached_db",
            "django.contrib.sessions.backends.cache",
            "django.contrib.sessions.backends.file",
        }:
            return None
        user = user if user is not None else getattr(request, "user", None)
        session = getattr(request, "session", None)
        if not user or not user.is_authenticated or not user.is_active or not user.is_staff or getattr(user, "is_test_account", False):
            return None
        if session is None or not session.session_key:
            return None
        if str(session.get(SESSION_KEY)) != str(user.pk):
            return None
        primary_at = session.get("_cfg_admin_primary_at")
        if not isinstance(primary_at, str):
            return None
        try:
            from datetime import datetime
            authenticated_at = datetime.fromisoformat(primary_at)
        except (ValueError, TypeError):
            return None
        if timezone.is_naive(authenticated_at) or authenticated_at > timezone.now():
            return None
        cutoff = getattr(user, "tokens_valid_after", None)
        if cutoff is not None and authenticated_at <= cutoff:
            return None
        auth_hash = session.get(HASH_SESSION_KEY)
        backend = session.get(BACKEND_SESSION_KEY)
        if not isinstance(auth_hash, str) or not backend or not constant_time_compare(auth_hash, user.get_session_auth_hash()):
            return None
        generation = getattr(user, "staff_mfa_generation", None)
        if generation is None or session.get("_cfg_admin_primary_generation") != str(generation):
            return None
        value = json.dumps([session.session_key, str(user.pk), backend, auth_hash, str(generation), primary_at])
        return salted_hmac("django_cfg.admin_mfa.binding", value, algorithm="sha256").hexdigest()

    @staticmethod
    def _admin_device_fingerprint(device):
        value = json.dumps([str(device.pk), device.secret, device.confirmed_at.isoformat(), str(device.admin_generation)])
        return salted_hmac("django_cfg.admin_mfa.device", value, algorithm="sha256").hexdigest()

    @classmethod
    def _admin_device(cls, user, *, lock=False):
        qs = TOTPDevice.objects.filter(
            user=user, status=DeviceStatus.ACTIVE, is_primary=True,
            confirmed_at__isnull=False,
        )
        return (qs.select_for_update() if lock else qs).first()

    @staticmethod
    def admin_mfa_enabled():
        from django_cfg.apps.system.accounts.models.settings import TwoFactorSettings

        policy = TwoFactorSettings.get_settings()
        return policy.enabled and policy.allow_totp

    @classmethod
    def is_admin_verified(cls, request):
        """No account JWT, user-wide verification or optional-device bypass."""
        binding = cls._admin_binding(request)
        if not binding or not request.is_secure() or not cls.admin_mfa_enabled():
            return False
        device = cls._admin_device(request.user)
        if device is None:
            return False
        from django_cfg.core.admin_access import get_admin_access
        max_age = timedelta(minutes=get_admin_access().staff_mfa_lifetime_minutes)
        qs = TwoFactorSession.objects.filter(
            user=request.user, purpose="admin", admin_binding=binding,
            admin_device_fingerprint=cls._admin_device_fingerprint(device),
            status=SessionStatus.VERIFIED, expires_at__gt=timezone.now(),
            verified_at__gte=timezone.now()-max_age,
        )
        cutoff = getattr(request.user, "tokens_valid_after", None)
        if cutoff is not None:
            qs = qs.filter(verified_at__gt=cutoff)
        return qs.exists()

    @classmethod
    @transaction.atomic
    def verify_admin(cls, request, code, *, is_backup_code=False, lifetime_minutes=30):
        """Verify and consume a factor for this staff session, not an API login.

        Serialize per staff user, with a bounded attempt window shared across
        new password sessions. No public pending challenge ID is created.
        """
        binding = cls._admin_binding(request)
        if not binding or not request.is_secure() or not cls.admin_mfa_enabled():
            return False
        user = User.objects.select_for_update().filter(pk=request.user.pk, is_active=True, is_staff=True).first()
        if (
            user is None or getattr(user, "is_test_account", False)
            or cls._admin_binding(request, user=user) != binding
        ):
            return False
        device = cls._admin_device(user, lock=True)
        if device is None:
            return False
        now = timezone.now()
        from django_cfg.apps.system.accounts.models.settings import TwoFactorSettings

        policy = TwoFactorSettings.get_settings()
        max_attempts = policy.max_failed_attempts
        window = timedelta(minutes=policy.session_lifetime_minutes)
        # Count every recent attempt, across all browser sessions, so logging
        # out or obtaining another password session does not reset the budget.
        if TwoFactorSession.objects.filter(
            user=user, purpose="admin", created_at__gte=now-window,
        ).count() >= max_attempts:
            return False
        attempt = TwoFactorSession.objects.create(
            user=user, purpose="admin", admin_binding=binding,
            admin_device_fingerprint=cls._admin_device_fingerprint(device),
            expires_at=now+window, max_attempts=max_attempts,
            ip_address=TwoFactorSession._get_client_ip(request) or None,
            user_agent=request.META.get("HTTP_USER_AGENT", "")[:500],
        )
        valid = False
        if isinstance(code, str) and 0 < len(code) <= 32:
            if is_backup_code:
                if policy.allow_backup_codes:
                    valid = BackupCodeService.verify_code(user, code)
            else:
                valid = TOTPService.verify_code(device, code)
        if not valid:
            attempt.record_attempt()
            attempt.mark_failed()
            return False

        # Elevation rotates the actual server-side session; other browser
        # sessions and later key rotations cannot inherit the proof.
        request.session.cycle_key()
        new_binding = cls._admin_binding(request, user=user)
        if not new_binding or new_binding == binding:
            attempt.mark_failed()
            return False
        attempt.admin_binding = new_binding
        attempt.expires_at = timezone.now() + timedelta(minutes=min(max(lifetime_minutes, 1), 60))
        attempt.save(update_fields=["admin_binding", "expires_at"])
        attempt.mark_verified()
        return True

    @classmethod
    @transaction.atomic
    def cleanup_expired(cls, older_than_hours: int = 24) -> int:
        """
        Clean up expired 2FA sessions.

        Args:
            older_than_hours: Remove sessions older than this many hours

        Returns:
            Number of sessions deleted
        """
        cutoff = timezone.now() - timedelta(hours=older_than_hours)

        # Mark expired pending sessions
        expired_count = TwoFactorSession.objects.filter(
            status=SessionStatus.PENDING,
            expires_at__lt=timezone.now(),
        ).update(status=SessionStatus.EXPIRED)

        # Delete old sessions
        deleted_count, _ = TwoFactorSession.objects.filter(
            created_at__lt=cutoff,
        ).delete()

        if expired_count or deleted_count:
            logger.info(
                f"Cleaned up 2FA sessions: {expired_count} expired, {deleted_count} deleted"
            )

        return deleted_count

    @classmethod
    def get_user_sessions(cls, user: User, status: Optional[str] = None):
        """
        Get 2FA sessions for user.

        Args:
            user: User to get sessions for
            status: Optional status filter

        Returns:
            QuerySet of TwoFactorSession instances
        """
        qs = TwoFactorSession.objects.filter(user=user, purpose="account")
        if status:
            qs = qs.filter(status=status)
        return qs.order_by("-created_at")
