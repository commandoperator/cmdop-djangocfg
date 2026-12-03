"""DRF Views for Profiles app.

A profile is private to its owner. Every user-facing route is scoped to
``request.user``: another user's profile is a 404 (no existence leak), never a
403, and no route lists, searches or edits other users' profiles. Staff manage
profiles in the Django admin; the only cross-user route here is ``stats``,
which requires ``IsAdminUser``.
"""

from django.db.models import Count, Q
from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import mixins, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.profiles.models import UserProfile
from apps.profiles.api.serializers import (
    UserProfileSerializer, UserProfileUpdateSerializer, UserProfileStatsSerializer
)


@extend_schema_view(
    list=extend_schema(
        summary="List own profile",
        description="The caller's own profile as a one-item page; other users' profiles are never listed.",
        tags=["Profiles"]
    ),
    retrieve=extend_schema(
        summary="Get own profile",
        description="The caller's own profile by id; any other id returns 404.",
        tags=["Profiles"]
    ),
    update=extend_schema(
        summary="Update own profile",
        description="Update the caller's own profile; any other id returns 404.",
        tags=["Profiles"]
    ),
    partial_update=extend_schema(
        summary="Partially update own profile",
        description="Partially update the caller's own profile; any other id returns 404.",
        tags=["Profiles"]
    ),
)
class UserProfileViewSet(mixins.ListModelMixin,
                         mixins.RetrieveModelMixin,
                         mixins.UpdateModelMixin,
                         viewsets.GenericViewSet):
    """
    The signed-in user's own profile.

    Profiles are created by a signal when the user is created, so there is no
    create route, and a profile lives and dies with its user, so there is no
    delete route.
    """

    queryset = UserProfile.objects.select_related('user')
    serializer_class = UserProfileSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_serializer_class(self):
        if self.action in ['update', 'partial_update']:
            return UserProfileUpdateSerializer
        return UserProfileSerializer

    def get_queryset(self):
        # Scope is derived from the request, never accepted from it: staff get
        # no cross-user access through this route either.
        return super().get_queryset().filter(user=self.request.user)

    @extend_schema(
        summary="Get profile statistics",
        description="Aggregate profile statistics. Staff only.",
        responses={200: UserProfileStatsSerializer},
        tags=["Profiles"]
    )
    @action(detail=False, methods=['get'], permission_classes=[permissions.IsAdminUser])
    def stats(self, request):
        """Get profile statistics (staff only)."""
        stats = {
            'total_profiles': UserProfile.objects.count(),
            'profiles_with_company': UserProfile.objects.exclude(company='').count(),
            'profiles_with_social_links': UserProfile.objects.filter(
                Q(website__isnull=False) | Q(github__isnull=False) |
                Q(twitter__isnull=False) | Q(linkedin__isnull=False)
            ).exclude(
                Q(website='') & Q(github='') & Q(twitter='') & Q(linkedin='')
            ).count(),
            'most_active_users': UserProfile.objects.select_related('user').annotate(
                total_activity=Count('posts_count') + Count('comments_count') + Count('orders_count')
            ).order_by('-posts_count', '-comments_count', '-orders_count')[:10]
        }

        serializer = UserProfileStatsSerializer(stats, context=self.get_serializer_context())
        return Response(serializer.data)

    @extend_schema(
        summary="Get my profile",
        description="Get current user's profile",
        responses={200: UserProfileSerializer},
        tags=["Profiles"]
    )
    @action(detail=False, methods=['get', 'put', 'patch'])
    def me(self, request):
        """Get or update current user's profile."""
        profile, created = UserProfile.objects.get_or_create(user=request.user)
        context = self.get_serializer_context()

        if request.method == 'GET':
            serializer = UserProfileSerializer(profile, context=context)
            return Response(serializer.data)

        elif request.method in ['PUT', 'PATCH']:
            partial = request.method == 'PATCH'
            serializer = UserProfileUpdateSerializer(profile, data=request.data, partial=partial, context=context)
            if serializer.is_valid():
                serializer.save()
                # Return full profile data
                full_serializer = UserProfileSerializer(profile, context=context)
                return Response(full_serializer.data)
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
