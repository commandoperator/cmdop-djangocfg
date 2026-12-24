"""Who may touch whose account in the admin.

Django lets anybody with the change permission for users edit every field, so such a person could make themself a superuser or
set a superuser's address and sign in as them. Here only a superuser changes roles, and only a superuser touches staff.
"""

from __future__ import annotations

ROLE_FIELDS = ("is_staff", "is_superuser", "groups", "user_permissions")


def may_touch(actor, target) -> bool:
    """A superuser everybody; others themself and people without a role."""
    return actor.is_superuser or target.pk == actor.pk or not (target.is_staff or target.is_superuser)


def touchable(actor, queryset, path: str = ""):
    """The rows of ``queryset`` whose user (at ``path``, such as ``user__``) the actor may touch."""
    if actor.is_superuser:
        return queryset
    return queryset.filter(**{f"{path}is_staff": False, f"{path}is_superuser": False})


__all__ = ["ROLE_FIELDS", "may_touch", "touchable"]
