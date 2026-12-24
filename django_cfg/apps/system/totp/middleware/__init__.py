"""Middleware for enforcing 2FA on protected paths."""
import logging

from typing import Callable, List, Optional

from django.conf import settings
from django.http import HttpRequest, JsonResponse


from django_cfg.middleware.authentication import user_of_jwt

from ..services import TwoFactorSessionService, TOTPService

logger = logging.getLogger(__name__)


class TwoFactorMiddleware:
    """
    Middleware to enforce 2FA verification for protected paths.

    Configure protected paths in settings:
    TOTP_PROTECTED_PATHS = [
        '/api/terminal/',
        '/api/agents/',
    ]
    """

    def __init__(self, get_response: Callable):
        self.get_response = get_response
        self.protected_paths: List[str] = getattr(settings, "TOTP_PROTECTED_PATHS", [])

    @staticmethod
    def _user(request: HttpRequest):
        """The session's user, or the one of a JWT: DRF reads the token only later, inside the view."""
        return request.user if request.user.is_authenticated else user_of_jwt(request)

    def __call__(self, request: HttpRequest):
        if self._should_check_2fa(request):
            if not self._is_2fa_verified(request):
                logger.warning(
                    f"2FA verification required for {request.path}, "
                    f"user: {self._user(request).pk}"
                )
                return JsonResponse(
                    {
                        "error": "2FA verification required for this action",
                        "code": "2FA_REQUIRED",
                    },
                    status=403,
                )

        response = self.get_response(request)
        return response

    def _should_check_2fa(self, request: HttpRequest) -> bool:
        """Check if this path requires 2FA verification."""
        if not any(request.path.startswith(protected) for protected in self.protected_paths):
            return False
        return self._user(request) is not None

    def _is_2fa_verified(self, request: HttpRequest) -> bool:
        """Check if user has valid 2FA verification."""
        user = self._user(request)
        if user is None:
            return False

        # Check if user has 2FA enabled
        if not TOTPService.has_active_device(user):
            return True  # 2FA not enabled, allow access

        # Check for recent verified session
        return TwoFactorSessionService.is_verified(user, request)




