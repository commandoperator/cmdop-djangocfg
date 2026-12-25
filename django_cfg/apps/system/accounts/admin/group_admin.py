"""
Group Admin v2.0 - NEW Declarative Pydantic Approach

Enhanced group management with Material Icons and clean declarative config.
"""

from django.contrib.auth.models import Group

from django_cfg.icons import Icons
from django_cfg.modules.django_admin import (
    AdminConfig,
    BadgeField,
    FieldsetConfig,
    computed_field,
)
from django_cfg.modules.django_admin.base import PydanticAdmin

# ===== Group Admin =====

group_config = AdminConfig(
    model=Group,

    # List display
    list_display=[
        "name",
        "users_count",
        "permissions_count"
    ],

    # Display fields with UI widgets
    display_fields=[
        BadgeField(
            name="name",
            title="Group Name",
            variant="primary",
            icon=Icons.GROUP,
            ordering="name"
        ),
    ],

    # Search
    search_fields=["name"],

    # Fieldsets
    fieldsets=[
        FieldsetConfig(
            title="Group Details",
            fields=["name"]
        ),
        FieldsetConfig(
            title="Permissions",
            fields=["permissions"],
            collapsed=True
        ),
    ],

    # Ordering
    ordering=["name"],
)


class GroupAdmin(PydanticAdmin):
    """
    Group admin using NEW Pydantic declarative approach.

    Features:
    - Clean declarative config
    - User and permission counts
    - Material Icons integration
    """
    config = group_config

    # A group is a set of rights, and its members get what is put into it: so it belongs to superusers, like the roles of a user.
    def has_add_permission(self, request):
        return super().has_add_permission(request) and request.user.is_superuser

    def has_change_permission(self, request, obj=None):
        return super().has_change_permission(request, obj) and request.user.is_superuser

    def has_delete_permission(self, request, obj=None):
        return super().has_delete_permission(request, obj) and request.user.is_superuser

    # Django-specific field
    filter_horizontal = ['permissions']

    # Custom display methods using decorators
    @computed_field("Users")
    def users_count(self, obj):
        """Count of users in this group."""
        count = obj.user_set.count()
        if count == 0:
            return None

        return self.html.badge(f"{count} user{'s' if count != 1 else ''}", variant="info", icon=Icons.PEOPLE)

    @computed_field("Permissions")
    def permissions_count(self, obj):
        """Count of permissions in this group."""
        count = obj.permissions.count()
        if count == 0:
            return self.html.badge("No permissions", variant="secondary"
            )

        return self.html.badge(f"{count} permission{'s' if count != 1 else ''}", variant="warning"
        )
