"""System check for API views that nobody closed.

django_cfg.W075  (``check --deploy``) A DRF view of the project names no ``permission_classes`` while the project's default lets
everybody in. Public views are fine; the check asks that somebody says so.

django_cfg.I082  (``check --deploy``) A public address of single records takes the row's number: /items/1/, /items/2/ and so on read the whole table,
past every limit of lists.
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
            yield route, getattr(callback, "cls", None) or getattr(callback, "view_class", None), getattr(callback, "initkwargs", None) or {}, callback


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
    for route, view, initkwargs, _ in _views(get_resolver().url_patterns):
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


def _numbered(route, view, initkwargs, callback) -> bool:
    """A record that everybody may read by a number that counts up. What only the code of a view can tell is left alone."""
    from django.db.models import AutoField, IntegerField
    from rest_framework.permissions import AllowAny, IsAuthenticatedOrReadOnly

    if "get_permissions" in {name for base in view.__mro__ if not base.__module__.startswith("rest_framework") for name in vars(base)}:
        return False
    permissions = initkwargs.get("permission_classes", view.permission_classes)
    model = getattr(initkwargs.get("queryset", view.queryset), "model", None)
    if model is None or not all(permission in (AllowAny, IsAuthenticatedOrReadOnly) for permission in permissions):
        return False
    actions = getattr(callback, "actions", None)
    if (actions or {}).get("get") != "retrieve" if actions is not None else not (hasattr(view, "retrieve") and hasattr(view, "get")):
        return False
    lookup = initkwargs.get("lookup_field", view.lookup_field)
    name = initkwargs.get("lookup_url_kwarg", view.lookup_url_kwarg) or lookup
    if "<format>" in route or (f"<{name}>" not in route and f":{name}>" not in route):  # `.json` is the same address again
        return False
    key = model._meta.pk
    return lookup in ("pk", key.name) and isinstance(key, (AutoField, IntegerField))


@register(Tags.security, deploy=True)
def check_records_by_number(app_configs, **kwargs):
    from django.core.checks import Info
    from django.urls import get_resolver
    from rest_framework.generics import GenericAPIView

    found = sorted({
        f"{view.__module__}.{view.__qualname__} ({route})" for route, view, initkwargs, callback in _views(get_resolver().url_patterns)
        if isinstance(view, type) and issubclass(view, GenericAPIView) and not view.__module__.startswith(_LIBRARIES) and _numbered(route, view, initkwargs, callback)
    })
    if not found:
        return []
    more = f" and {len(found) - _SHOWN} more" if len(found) > _SHOWN else ""
    return [Info(
        f"{len(found)} public address(es) of a record count up with the table: {', '.join(found[:_SHOWN])}{more}.",
        hint="Whoever counts from 1 reads all of it, and how many there are. Look a public record up by a slug or a random id (`lookup_field`), or leave it when the table is no secret.",
        id="django_cfg.I082",
    )]
