"""
Client API Mixin.

Common configuration for client API endpoints (authenticated users).
"""
from rest_framework.authentication import SessionAuthentication
from rest_framework.permissions import IsAuthenticated

# Use django_cfg's JWT auth (NOT stock simplejwt JWTAuthentication): it adds
# last-login tracking, is_active checks and the sign-out cutoff.
from django_cfg.middleware.authentication import JWTAuthenticationWithLastLogin


#: The person at the site, by their own sign-in. For what decides how somebody signs in, or gives access that lasts: an API key (one lies in many a
#: script) must not turn off a second factor, connect a stranger's GitHub or make a connection.
OWN_SIGN_IN = [
    JWTAuthenticationWithLastLogin,  # JWT (Bearer)
    SessionAuthentication,           # Django session
]


class ClientAPIMixin:
    """
    Mixin for client API endpoints (authenticated regular users).

    Provides:
    - JWT and Session authentication
    - IsAuthenticated permission requirement

    Usage:
        class MyViewSet(ClientAPIMixin, viewsets.ModelViewSet):
            queryset = MyModel.objects.all()
            serializer_class = MySerializer

            def get_queryset(self):
                # Filter by current user
                return super().get_queryset().filter(user=self.request.user)

    Authentication Methods:
        1. JWT Token (Bearer): For frontend SPA authentication
        2. Session: For web browser sessions

    All endpoints require authenticated user (not necessarily admin).
    """

    authentication_classes = OWN_SIGN_IN
    permission_classes = [IsAuthenticated]
