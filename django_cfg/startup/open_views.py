"""System check for API views that nobody closed.

django_cfg.W075  (``check --deploy``) A DRF view of the project names no ``permission_classes`` while the project's default lets
everybody in. Public views are fine; the check asks that somebody says so.
"""

from __future__ import annotations

from django.core.checks import Tags, Warning, register

_SHOWN = 10
_LIBRARIES = ("rest_framework", "drf_spectacular", "adrf", "django_cfg.", "rest_framework_simplejwt")


def _views(patterns, prefix=""):
    for entry in patterns:
        route = f"{prefix}{entry.pattern}"
        nested = getattr(entry, "url_patterns", None)
        if nested is not None:
            yield from _views(nested, route)
        else:
            callback = entry.callback
            yield route, getattr(callback, "cls", None) or getattr(callback, "view_class", None), getattr(callback, "initkwargs", None) or {}


def _says_who(view, initkwargs) -> bool:
    from rest_framework.views import APIView

    if "permission_classes" in initkwargs or view.__module__.startswith(_LIBRARIES):
        return True
    own = [base for base in view.__mro__ if not base.__module__.startswith(("rest_framework", "adrf"))]
    # `@api_view` copies the default onto every view it makes, so the default itself says nothing.
    return any(
        "get_permissions" in vars(base) or vars(base).get("permission_classes", APIView.permission_classes) is not APIView.permission_classes
        for base in own
    )


@register(Tags.security, deploy=True)
def check_open_views(app_configs, **kwargs):
    from django.urls import get_resolver
    from rest_framework.permissions import AllowAny
    from rest_framework.settings import api_settings
    from rest_framework.views import APIView

    if any(permission is not AllowAny for permission in api_settings.DEFAULT_PERMISSION_CLASSES):
        return []
    found: dict[str, str] = {}
    for route, view, initkwargs in _views(get_resolver().url_patterns):
        if isinstance(view, type) and issubclass(view, APIView) and not _says_who(view, initkwargs):
            name = view.__name__ if view.__qualname__ == "WrappedAPIView" else view.__qualname__  # `@api_view`: the function's
            found.setdefault(f"{view.__module__}.{name}", route)
    if not found:
        return []
    names = [f"{name} ({route})" for name, route in sorted(found.items())]
    more = f" and {len(names) - _SHOWN} more" if len(names) > _SHOWN else ""
    return [Warning(
        f"{len(names)} API view(s) name no permission_classes and are open to everybody: {', '.join(names[:_SHOWN])}{more}.",
        hint="Set permission_classes on each, [AllowAny] where it is meant to be public, or DEFAULT_PERMISSION_CLASSES for all.",
        id="django_cfg.W075",
    )]
