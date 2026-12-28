"""Set up a second factor during a sign-in that requires one.

The person proved the first factor and has no tokens yet: the setup session in the body is the only credential here, and
no other endpoint accepts it.
"""

import logging

from django.db import transaction
from drf_spectacular.utils import extend_schema
from rest_framework import permissions, status, viewsets
from rest_framework.response import Response

from django_cfg.core.contract import SIGN_IN_STEP

from ..models import DeviceStatus, TOTPDevice
from ..permissions import ManagedStaffFactors, operator_managed
from ..serializers.setup import (
    RequiredConfirmResponseSerializer,
    RequiredConfirmSerializer,
    RequiredSetupSerializer,
    SetupResponseSerializer,
)
from ..services import BackupCodeService, TOTPService, TwoFactorSessionService
from .setup import _start
from .verify import _session_state_error

logger = logging.getLogger(__name__)


def _refuse(error: str, code: str, http: int = status.HTTP_400_BAD_REQUEST, **more) -> Response:
    return Response({"error": error, "code": code, **more}, status=http)


def _open(session_id):
    """(locked session, None) or (None, the refusal)."""
    session = TwoFactorSessionService.lock_setup_session(session_id)
    if session is None or not session.user.is_active:
        return None, _refuse("Setup session not found", "SESSION_NOT_FOUND", status.HTTP_404_NOT_FOUND)
    refusal = _session_state_error(session)
    if refusal is None and operator_managed(session.user):
        refusal = _refuse(ManagedStaffFactors.message, "OPERATOR_MANAGED", status.HTTP_403_FORBIDDEN)
    if refusal is None and TOTPService.has_active_device(session.user):
        # Set up elsewhere meanwhile: the new factor decides from now on, not this older session.
        refusal = _refuse("2FA is already enabled. Please login again.", "2FA_ALREADY_ENABLED")
    return (None, refusal) if refusal is not None else (session, None)


class RequiredSetupViewSet(viewsets.GenericViewSet):
    """The setup step of a sign-in: `setup` gives the QR code, `confirm` takes the first code and gives tokens."""

    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    serializer_class = RequiredSetupSerializer

    @extend_schema(
        request=RequiredSetupSerializer, responses={200: SetupResponseSerializer}, tags=["cfg_totp_setup"],
        extensions=SIGN_IN_STEP,
    )
    @transaction.atomic
    def setup(self, request):
        """Start the setup a sign-in waits for."""
        serializer = RequiredSetupSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        session, refusal = _open(serializer.validated_data["setup_session_id"])
        if refusal is not None:
            return refusal
        return Response(_start(session.user, serializer.validated_data["device_name"]))

    @extend_schema(
        request=RequiredConfirmSerializer, responses={200: RequiredConfirmResponseSerializer}, tags=["cfg_totp_setup"],
        extensions=SIGN_IN_STEP,
    )
    @transaction.atomic
    def confirm(self, request):
        """Confirm the first code: the factor is on, the backup codes are shown once, the sign-in is finished."""
        from django_cfg.apps.system.accounts.serializers import UserSerializer
        from django_cfg.apps.system.accounts.services.sign_in import issue_tokens

        serializer = RequiredConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        session, refusal = _open(data["setup_session_id"])
        if refusal is not None:
            return refusal
        user = session.user
        device = TOTPDevice.objects.filter(id=data["device_id"], user=user, status=DeviceStatus.PENDING).first()
        if device is None:
            return _refuse("Device not found or already confirmed", "DEVICE_NOT_FOUND", status.HTTP_404_NOT_FOUND)
        if not TOTPService.confirm_device(device, data["code"]):
            session.record_attempt()
            return _refuse("Invalid verification code", "INVALID_CODE", attempts_remaining=session.attempts_remaining)

        # It proved the new factor, so it counts as this account's verified challenge.
        session.purpose = "account"
        session.save(update_fields=["purpose"])
        session.mark_verified()
        codes = BackupCodeService.generate_codes(user)
        tokens = issue_tokens(user, request, type(self), by_authenticator=True)
        logger.info("User %s set up the required second factor and signed in", user.pk)
        return Response({
            "message": "2FA enabled successfully",
            "backup_codes": codes,
            "backup_codes_warning": "Store these codes securely. They will not be shown again.",
            "access_token": tokens["access"],
            "refresh_token": tokens["refresh"],
            "user": UserSerializer(user, context={"request": request}).data,
        })
