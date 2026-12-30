"""
OAuth Views

One authorize/callback pair per provider, built from the provider registry
(``make_views``), so GitHub and Google share every line of the flow. URLs stay
literal per provider (``oauth/github/*``, ``oauth/google/*``) to keep generated
operation ids stable.
"""

import logging
from typing import Dict, Tuple, Type

from django.db import transaction
from django.utils.decorators import method_decorator
from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from django_cfg.mixins import OWN_SIGN_IN
from django_cfg.core.cache_outage import rate_limited
from django_cfg.core.contract import SIGN_IN_STEP
from django_cfg.core.site import site_key

from ..models.oauth import OAuthConnection
from ..models.sign_in_count import SignInStep
from ..serializers.oauth import (
    OAuthLinkCompleteRequestSerializer,
    OAuthLinkStartRequestSerializer,
    OAuthAuthorizeRequestSerializer,
    OAuthAuthorizeResponseSerializer,
    OAuthCallbackRequestSerializer,
    OAuthConnectionSerializer,
    OAuthDisconnectRequestSerializer,
    OAuthErrorSerializer,
    OAuthProvidersResponseSerializer,
    OAuthTokenResponseSerializer,
)
from ..services.oauth import (
    OAuthError,
    OAuthErrorCode,
    OAuthService,
    all_providers,
    enabled_providers,
    finalize_login,
    get_provider,
)
from ..services.oauth.notice import tell_owner_of_connection
from ..services.oauth.redirect import resolve_redirect_uri
from ..services.sign_in_totals import CountsSignIns
from ..tokens import second_factor_is_fresh

logger = logging.getLogger(__name__)


def error_response(code: OAuthErrorCode, description: str = "", status_code: int = 0, email: str = "") -> Response:
    """The wire shape of every OAuth failure: ``{error, error_description}``, and ``email`` when it was refused."""
    error = OAuthError(code, description or None)
    return Response(
        {"error": error.code.value, "error_description": error.description, **({"email": email} if email else {})},
        status=status_code or error.status,
    )


@extend_schema(tags=["cfg_accounts_oauth"])
class OAuthProvidersView(APIView):
    """List the sign-in providers that are configured."""

    permission_classes = [AllowAny]
    authentication_classes = []

    @extend_schema(
        responses={200: OAuthProvidersResponseSerializer},
        summary="List OAuth providers",
        description="Providers that are configured, in display order. The login screen shows exactly these buttons.",
    )
    def get(self, request):  # noqa: ARG002
        return Response({
            "providers": [{"id": p.id, "name": p.name, "icon": p.icon} for p in enabled_providers()],
        })


# The flow runs outside the request transaction: the state must be spent for
# good the moment it is read (a rollback would un-spend it), and no transaction
# should stay open across calls to the provider.
@method_decorator(transaction.non_atomic_requests, name="dispatch")
class OAuthAuthorizeView(CountsSignIns, APIView):
    """Start the flow for ``provider_id``: returns the authorization URL and the state."""

    permission_classes = [AllowAny]
    authentication_classes = []
    provider_id = ""
    counts_as = SignInStep.ASKED

    @property
    def sign_in_way(self):
        return self.provider_id

    def post(self, request):
        provider = get_provider(self.provider_id)
        if not provider.is_enabled():
            return error_response(provider.disabled_code)
        if getattr(request, "limited", False):
            return error_response(OAuthErrorCode.RATE_LIMITED)

        serializer = OAuthAuthorizeRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            redirect_uri = resolve_redirect_uri(
                request, provider.id, serializer.validated_data.get("redirect_uri", "")
            )
            authorization_url, state = OAuthService.start(
                provider,
                redirect_uri=redirect_uri,
                source_url=serializer.validated_data.get("source_url", ""),
                select_account=serializer.validated_data["select_account"],
            )
        except OAuthError as exc:
            logger.warning("OAuth %s authorize refused: %s", provider.id, exc.code.value)
            return error_response(exc.code, exc.description)
        except Exception:
            logger.exception("OAuth %s authorize failed", provider.id)
            return error_response(OAuthErrorCode.SERVER_ERROR)

        return Response({"authorization_url": authorization_url, "state": state})


@method_decorator(transaction.non_atomic_requests, name="dispatch")
class OAuthCallbackView(CountsSignIns, APIView):
    """Finish the flow for ``provider_id``: consume the state, exchange the code, sign the user in."""

    permission_classes = [AllowAny]
    authentication_classes = []
    provider_id = ""

    @property
    def sign_in_way(self):
        return self.provider_id

    def post(self, request):
        provider = get_provider(self.provider_id)
        if not provider.is_enabled():
            return error_response(provider.disabled_code)
        if getattr(request, "limited", False):
            return error_response(OAuthErrorCode.RATE_LIMITED)

        serializer = OAuthCallbackRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return error_response(OAuthErrorCode.INVALID_STATE)

        try:
            result = OAuthService.complete(
                provider,
                code=serializer.validated_data["code"],
                state=serializer.validated_data["state"],
                existing_only=serializer.validated_data["existing_only"],
            )
            body = finalize_login(request, result, sender=type(self))
        except OAuthError as exc:
            logger.warning("OAuth %s callback refused: %s", provider.id, exc.code.value)
            return error_response(exc.code, exc.description, email=exc.email)
        except Exception:
            logger.exception("OAuth %s callback failed", provider.id)
            return error_response(OAuthErrorCode.SERVER_ERROR)

        return Response(body)


@method_decorator(transaction.non_atomic_requests, name="dispatch")
class OAuthLinkStartView(APIView):
    """The signed-in user connects ``provider_id`` to this account (second factor first)."""

    authentication_classes = OWN_SIGN_IN
    permission_classes = [IsAuthenticated]
    provider_id = ""

    def post(self, request):
        provider = get_provider(self.provider_id)
        if not provider.is_enabled():
            return error_response(provider.disabled_code)
        if getattr(request, "limited", False):
            return error_response(OAuthErrorCode.RATE_LIMITED)
        serializer = OAuthLinkStartRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            redirect_uri = resolve_redirect_uri(request, provider.id, serializer.validated_data.get("redirect_uri", ""))
            authorization_url, state = OAuthService.start_link(
                provider, request.user, redirect_uri=redirect_uri, code=serializer.validated_data.get("code", ""),
                just_confirmed=second_factor_is_fresh(request.auth),
            )
        except OAuthError as exc:
            logger.warning("OAuth %s link start refused: %s", provider.id, exc.code.value)
            return error_response(exc.code, exc.description)
        except Exception:
            logger.exception("OAuth %s link start failed", provider.id)
            return error_response(OAuthErrorCode.SERVER_ERROR)
        return Response({"authorization_url": authorization_url, "state": state})


@method_decorator(transaction.non_atomic_requests, name="dispatch")
class OAuthLinkCompleteView(APIView):
    """Finish the link for the same signed-in user; never signs anyone in."""

    authentication_classes = OWN_SIGN_IN
    permission_classes = [IsAuthenticated]
    provider_id = ""

    def post(self, request):
        provider = get_provider(self.provider_id)
        if not provider.is_enabled():
            return error_response(provider.disabled_code)
        if getattr(request, "limited", False):
            return error_response(OAuthErrorCode.RATE_LIMITED)
        serializer = OAuthLinkCompleteRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return error_response(OAuthErrorCode.INVALID_STATE)
        try:
            connection = OAuthService.complete_link(
                provider, request.user,
                code=serializer.validated_data["code"], state=serializer.validated_data["state"],
            )
        except OAuthError as exc:
            logger.warning("OAuth %s link refused: %s", provider.id, exc.code.value)
            return error_response(exc.code, exc.description)
        except Exception:
            logger.exception("OAuth %s link failed", provider.id)
            return error_response(OAuthErrorCode.SERVER_ERROR)
        tell_owner_of_connection(
            request.user, provider.name, connection.provider_username or connection.provider_email, site=site_key(request),
        )
        return Response(OAuthConnectionSerializer(connection).data)


LINK_ERRORS = {code: OAuthErrorSerializer for code in (400, 403, 404, 409, 429, 502)}


def make_link_views(provider) -> Tuple[Type[APIView], Type[APIView]]:
    """The explicit link start and complete views of one provider."""
    start = type(f"{provider.name}LinkStartView", (OAuthLinkStartView,),
                 {"provider_id": provider.id, "__doc__": f"Connect {provider.name} to the signed-in account."})
    complete = type(f"{provider.name}LinkCompleteView", (OAuthLinkCompleteView,),
                    {"provider_id": provider.id, "__doc__": f"Finish connecting {provider.name}."})
    # Closed without the cache: this limit also stands between a stolen session and the authenticator code.
    start = method_decorator(rate_limited(key="user_or_ip", rate="10/m", on_outage=True), name="post")(start)
    complete = method_decorator(rate_limited(key="user_or_ip", rate="10/m", on_outage=True), name="post")(complete)
    start = extend_schema_view(post=extend_schema(
        tags=["cfg_accounts_oauth"], request=OAuthLinkStartRequestSerializer,
        responses={200: OAuthAuthorizeResponseSerializer, **LINK_ERRORS},
        summary=f"Start connecting {provider.name}",
        description=(
            f"The signed-in user connects {provider.name} to this account. With an authenticator app the "
            "current code is required; staff accounts need one. Redirect to the returned URL; on return "
            "call link complete, not the sign-in callback."
        ),
    ))(start)
    complete = extend_schema_view(post=extend_schema(
        tags=["cfg_accounts_oauth"], request=OAuthLinkCompleteRequestSerializer,
        responses={200: OAuthConnectionSerializer, **LINK_ERRORS},
        summary=f"Finish connecting {provider.name}",
        description="Consumes the link state of the same signed-in user and stores the connection.",
    ))(complete)
    return start, complete


LINK_VIEWS: Dict[str, Tuple[Type[APIView], Type[APIView]]] = {}


def make_views(provider) -> Tuple[Type[APIView], Type[APIView]]:
    """The authorize and callback view classes of one provider, documented for OpenAPI."""
    authorize = type(
        f"{provider.name}AuthorizeView",
        (OAuthAuthorizeView,),
        {"provider_id": provider.id, "__doc__": f"Start {provider.name} sign-in."},
    )
    callback = type(
        f"{provider.name}CallbackView",
        (OAuthCallbackView,),
        {"provider_id": provider.id, "__doc__": f"Complete {provider.name} sign-in."},
    )
    authorize = method_decorator(rate_limited(key="ip", rate="20/m", on_outage=False), name="post")(authorize)
    callback = method_decorator(rate_limited(key="ip", rate="10/m", on_outage=False), name="post")(callback)
    authorize = extend_schema_view(
        post=extend_schema(
            tags=["cfg_accounts_oauth"],
            request=OAuthAuthorizeRequestSerializer,
            responses={200: OAuthAuthorizeResponseSerializer, 400: OAuthErrorSerializer, 503: OAuthErrorSerializer},
            summary=f"Start {provider.name} OAuth",
            description=(
                f"Generate the {provider.name} authorization URL. Redirect the user to it to start "
                "authentication. The redirect URI is derived from the request Origin."
            ),
        )
    )(authorize)
    callback = extend_schema_view(
        post=extend_schema(
            tags=["cfg_accounts_oauth"],
            request=OAuthCallbackRequestSerializer,
            responses={
                200: OAuthTokenResponseSerializer,
                400: OAuthErrorSerializer,
                403: OAuthErrorSerializer,
                404: OAuthErrorSerializer,
                429: OAuthErrorSerializer,
                502: OAuthErrorSerializer,
            },
            summary=f"Complete {provider.name} OAuth",
            description=(
                f"Exchange the authorization code for JWT tokens. Call this after {provider.name} "
                "redirects back with a code. The state is single use."
            ),
            extensions=SIGN_IN_STEP,
        )
    )(callback)
    return authorize, callback


PROVIDER_VIEWS: Dict[str, Tuple[Type[APIView], Type[APIView]]] = {
    provider.id: make_views(provider) for provider in all_providers()
}
LINK_VIEWS.update({provider.id: make_link_views(provider) for provider in all_providers()})


@extend_schema(tags=["cfg_accounts_oauth"])
class OAuthConnectionsView(APIView):
    """
    Manage user's OAuth connections.

    List all OAuth connections for the authenticated user.
    """

    authentication_classes = OWN_SIGN_IN
    permission_classes = [IsAuthenticated]

    @extend_schema(
        responses={200: OAuthConnectionSerializer(many=True)},
        summary="List OAuth connections",
        description="Get all OAuth connections for the current user.",
    )
    def get(self, request):
        connections = OAuthConnection.objects.filter(user=request.user)
        serializer = OAuthConnectionSerializer(connections, many=True)
        return Response(serializer.data)


@extend_schema_view(
    post=extend_schema(
        tags=["cfg_accounts_oauth"],
        request=OAuthDisconnectRequestSerializer,
        responses={
            200: {'type': 'object', 'properties': {'message': {'type': 'string'}}},
            400: OAuthErrorSerializer,
            404: OAuthErrorSerializer,
        },
        summary="Disconnect OAuth provider",
        description="Remove OAuth connection for the specified provider.",
    )
)
class OAuthDisconnectView(APIView):
    """
    Disconnect OAuth provider from user account.

    Removes the OAuth connection. User can still login with email/OTP.
    """

    authentication_classes = OWN_SIGN_IN
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = OAuthDisconnectRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        provider = serializer.validated_data['provider']

        # Check if connection exists
        connection = OAuthConnection.objects.filter(
            user=request.user,
            provider=provider,
        ).first()

        if not connection:
            return Response(
                {
                    'error': OAuthErrorCode.NOT_FOUND.value,
                    'error_description': f'No {provider} connection found',
                },
                status=status.HTTP_404_NOT_FOUND
            )

        # Delete connection
        connection.delete()

        logger.info(f"User {request.user.email} disconnected {provider}")

        return Response({
            'message': f'{provider.title()} disconnected successfully',
        })
