"""
OAuth Serializers

Request/Response serializers for OAuth authentication endpoints.
"""

from rest_framework import serializers

from django_cfg.core.site import resolve_source_url

from ..models.oauth import OAuthConnection, OAuthProvider
from ..services.oauth.base import oauth_error_choices


class OAuthAuthorizeRequestSerializer(serializers.Serializer):
    """Request to start OAuth flow."""

    redirect_uri = serializers.URLField(
        required=False,
        allow_blank=True,
        help_text=(
            "Optional. Must be `<origin>/auth?provider=<id>` for an origin of the resolved site; "
            "anything else is rejected with `origin_not_allowed`. Omit it: the server derives it "
            "from the request Origin."
        )
    )

    source_url = serializers.URLField(
        required=False,
        allow_blank=True,
        help_text="Optional source URL for registration tracking"
    )

    select_account = serializers.BooleanField(
        required=False,
        default=False,
        help_text="Make the provider ask which account to use. Google always asks; GitHub only when this is true"
    )

    def validate_source_url(self, value):
        # A site's `site_url`, never the raw value: see `resolve_source_url`.
        return resolve_source_url(value) or ""


class OAuthAuthorizeResponseSerializer(serializers.Serializer):
    """Response with OAuth authorization URL."""

    authorization_url = serializers.URLField(
        help_text="Full URL to redirect user to OAuth provider"
    )

    state = serializers.CharField(
        help_text="State token for CSRF protection. Store this and verify on callback."
    )


class OAuthCallbackRequestSerializer(serializers.Serializer):
    """Request to complete OAuth flow (callback handler)."""

    code = serializers.CharField(
        max_length=2048,
        help_text="Authorization code from OAuth provider callback"
    )

    state = serializers.CharField(
        max_length=64,
        help_text="State token from the authorize response; single use"
    )

    redirect_uri = serializers.URLField(
        required=False,
        allow_blank=True,
        help_text="Ignored. The server reuses the redirect URI stored with the state."
    )

    existing_only = serializers.BooleanField(
        required=False,
        default=False,
        help_text="Sign in only: a person without an account gets 403 `registration_closed` and no account"
    )

class OAuthLinkStartRequestSerializer(serializers.Serializer):
    """Start an explicit link of a sign-in method to the signed-in account."""

    code = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=16,
        help_text="Current code from the user's authenticator app; required when the account has one",
    )
    redirect_uri = serializers.URLField(
        required=False,
        allow_blank=True,
        help_text="As for authorize: `<origin>/auth?provider=<id>`; omit to derive it from the Origin",
    )


class OAuthLinkCompleteRequestSerializer(serializers.Serializer):
    """Finish an explicit link: the provider's code and the state from link start."""

    code = serializers.CharField(max_length=2048, help_text="Authorization code from the provider callback")
    state = serializers.CharField(max_length=64, help_text="State from link start; single use, bound to this user")


class OAuthTokenResponseSerializer(serializers.Serializer):
    """
    Response with JWT tokens after OAuth authentication.

    When 2FA is required:
    - requires_2fa: True
    - session_id: UUID of 2FA verification session
    - access/refresh/user: null

    When 2FA is not required:
    - requires_2fa: False
    - session_id: null
    - access/refresh/user: populated
    """

    requires_2fa = serializers.BooleanField(
        default=False,
        help_text="True if 2FA verification is required"
    )

    session_id = serializers.UUIDField(
        required=False,
        allow_null=True,
        help_text="2FA session ID (only when requires_2fa=True)"
    )

    access = serializers.CharField(
        required=False,
        allow_null=True,
        help_text="JWT access token (null when requires_2fa=True)"
    )

    refresh = serializers.CharField(
        required=False,
        allow_null=True,
        help_text="JWT refresh token (null when requires_2fa=True)"
    )

    user = serializers.DictField(
        required=False,
        allow_null=True,
        help_text="Authenticated user info (null when requires_2fa=True)"
    )

    is_new_user = serializers.BooleanField(
        required=False,
        default=False,
        help_text="True if a new user was created during this OAuth flow"
    )

    is_new_connection = serializers.BooleanField(
        required=False,
        default=False,
        help_text="True if a new OAuth connection was created"
    )

    requires_2fa_setup = serializers.BooleanField(
        default=False,
        help_text="The project requires a second factor and this account has none: set it up to finish the sign-in",
    )
    setup_session_id = serializers.UUIDField(
        required=False, allow_null=True,
        help_text="Session for /cfg/totp/setup/required/ (only when requires_2fa_setup=True); no tokens until then",
    )
    should_prompt_2fa = serializers.BooleanField(
        required=False,
        help_text="True if user should be prompted to enable 2FA"
    )


class OAuthConnectionSerializer(serializers.ModelSerializer):
    """Serializer for OAuth connection info (user-facing)."""

    provider_display = serializers.CharField(
        source='get_provider_display',
        read_only=True
    )

    class Meta:
        model = OAuthConnection
        fields = [
            'id',
            'provider',
            'provider_display',
            'provider_username',
            'provider_email',
            'provider_avatar_url',
            'connected_at',
            'last_login_at',
        ]
        read_only_fields = fields


class OAuthProviderInfoSerializer(serializers.Serializer):
    """One enabled sign-in provider."""

    id = serializers.ChoiceField(choices=OAuthProvider.choices, help_text="Provider id")
    name = serializers.CharField(help_text="Display name")
    icon = serializers.CharField(help_text="Icon key")


class OAuthProvidersResponseSerializer(serializers.Serializer):
    """Response with available OAuth providers."""

    providers = OAuthProviderInfoSerializer(
        many=True,
        help_text="Providers that are configured, in display order. The login screen shows exactly these."
    )


class OAuthDisconnectRequestSerializer(serializers.Serializer):
    """Request to disconnect OAuth provider."""

    provider = serializers.ChoiceField(
        choices=OAuthProvider.choices,
        help_text="OAuth provider to disconnect"
    )


class OAuthErrorSerializer(serializers.Serializer):
    """Error response for OAuth endpoints."""

    error = serializers.ChoiceField(
        choices=oauth_error_choices(),
        help_text="Error code (closed set)"
    )

    error_description = serializers.CharField(
        required=False,
        help_text="Human-readable error description"
    )

    email = serializers.EmailField(
        required=False,
        help_text="Only with `registration_closed` and `link_not_allowed` on a callback: the address the person has just proved at the provider"
    )
