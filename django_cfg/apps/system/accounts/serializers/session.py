"""Apply the existing account session cutoff to refresh as well as access."""
from django.contrib.auth import get_user_model
from django.db import connection, transaction
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.settings import api_settings


class SessionBoundRefreshSerializer(TokenRefreshSerializer):
    """Preserve stock rotation/blacklist; reject a retired input credential."""

    @transaction.atomic
    def validate(self, attrs):
        refresh = self.token_class(attrs["refresh"])
        user_id = refresh.get(api_settings.USER_ID_CLAIM)
        users = get_user_model().objects.select_for_update(
            no_key=True,
        ) if connection.features.has_select_for_no_key_update else get_user_model().objects.select_for_update()
        user = users.filter(**{api_settings.USER_ID_FIELD: user_id}).first() if user_id is not None else None
        if user is None or not api_settings.USER_AUTHENTICATION_RULE(user) or getattr(user, "is_deleted", False):
            raise AuthenticationFailed("No active account found for the given token.", code="no_active_account")
        cutoff = getattr(user, "tokens_valid_after", None)
        if cutoff is not None:
            issued_at = refresh.get("iat")
            if type(issued_at) is not int or issued_at <= int(cutoff.timestamp()):
                raise AuthenticationFailed("Session was ended, sign in again.", code="token_revoked")
        from ..services.sign_in import must_set_up_second_factor

        # A session from before the requirement, or of a person who switched their factor off, ends here.
        if must_set_up_second_factor(user):
            raise AuthenticationFailed("A second factor is required, sign in again.", code="second_factor_required")
        # Hold the account lock through validation and stock issuance. A
        # concurrent cutoff either wins first or invalidates the issued pair.
        return super().validate(attrs)
