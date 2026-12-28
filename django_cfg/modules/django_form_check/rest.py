"""What a form's view of the REST framework needs around the mark. The mark itself is taken in the view: `mark(request)`."""

from __future__ import annotations

from rest_framework.permissions import BasePermission

from . import marks


class SignedMark(BasePermission):
    """For a form that only a signed-in account may send: `permission_classes = [IsAuthenticated | SignedMark]`.

    The check has no account, so this proves the way of the lead and not the sign-in.
    """

    def has_permission(self, request, view) -> bool:
        return marks.signed(request)

    def has_object_permission(self, request, view, obj) -> bool:
        return False  # a check sends a form; it opens nobody's record


class CheckedThrottle:
    """Before a throttle class: `class ContactThrottle(CheckedThrottle, AnonRateThrottle)`.

    The limit runs for a check as for a visitor, only its refusal does not count. A check that skipped the limit would stay green
    while the limit's cache is down and every visitor gets an error.
    """

    def allow_request(self, request, view) -> bool:
        return super().allow_request(request, view) or marks.signed(request)
