"""What the listed extensions (``DjangoConfig.extensions``) do once Django runs: routes, system checks, secrets at start."""

from __future__ import annotations

import importlib
from typing import TYPE_CHECKING, Any

from django.apps import apps
from django.core import checks, mail
from django.core.exceptions import ImproperlyConfigured, MiddlewareNotUsed
from django.urls import include, path

if TYPE_CHECKING:
    from django_cfg.models.django.extension import Extension, ExtensionRoute


def listed_extensions() -> list[Extension]:
    from django_cfg.core.state import get_current_config

    return list(getattr(get_current_config(), "extensions", None) or [])


def _pattern(ext: Extension, route: ExtensionRoute) -> Any:
    try:
        return path(f"{ext.mount}/{route.path}", include(route.urlconf))
    except Exception as exc:
        raise ImproperlyConfigured(
            f"extension {ext.name!r}: route {route.path!r} ({route.urlconf}) does not load: {type(exc).__name__}: {exc}"
        ) from exc


def listed_urlpatterns(group: str | None = None) -> list[Any]:
    """The routes of every listed extension, or those of one client group. A route that does not load is an error."""
    return [
        _pattern(ext, route)
        for ext in listed_extensions()
        for route in ext.routes()
        if group is None or route.group == group
    ]


def is_extension_group(name: str) -> bool:
    return any(group.name == name for ext in listed_extensions() for group in ext.client_groups())


def extension_enum_names() -> dict[str, Any]:
    return {name: choices for ext in listed_extensions() for name, choices in ext.enum_names().items()}


def extension_app_names() -> set[str]:
    """The apps of the listed extensions, as listed and by ``AppConfig.name``: an extension may list ``desk.apps.DeskConfig`` for ``desk``."""
    listed = {app for ext in listed_extensions() for app in ext.apps()}
    if not listed:
        return listed
    configs = apps.get_app_configs()
    return listed | {config.name for config in configs if f"{type(config).__module__}.{type(config).__qualname__}" in listed}


class ExtensionSecretsMiddleware:
    """Stops a web process that lacks a secret of an extension, then steps aside.

    Django builds the middleware when a process starts to serve, and not in ``migrate``, ``makemigrations`` or the client generator:
    a build needs no secrets. Tests use the same handler, so there it does nothing.
    """

    sync_capable = async_capable = True

    def __init__(self, get_response: Any) -> None:
        if not hasattr(mail, "outbox"):  # set by Django's test environment only
            for ext in listed_extensions():
                ext.require_secrets()
        raise MiddlewareNotUsed


@checks.register("django_cfg")
def check_user_attributes(app_configs: Any, **kwargs: Any) -> list[checks.CheckMessage]:
    """django_cfg.E080: an extension uses a field or method that the host's user model has not got."""
    from django.contrib.auth import get_user_model

    user = get_user_model()
    return [
        checks.Error(
            f"extension {ext.name!r} needs {user.__name__}.{name}, and the user model has not got it.",
            hint="Use the user model of django-cfg, or add the field or method to yours.",
            id="django_cfg.E080",
        )
        for ext in listed_extensions()
        for name in ext.user_attributes
        if not hasattr(user, name)
    ]


@checks.register("django_cfg", deploy=True)
def check_secrets(app_configs: Any, **kwargs: Any) -> list[checks.CheckMessage]:
    """django_cfg.E081, only in ``check --deploy``: a build has no secrets, and must be able to run ``check``."""
    return [
        checks.Error(
            f"extension {ext.name!r}: missing secrets: {', '.join(missing)}.",
            hint="Set each as a variable, or name its file in <NAME>_FILE. A web process does not start without them.",
            id="django_cfg.E081",
        )
        for ext in listed_extensions()
        if (missing := ext.missing_secrets())
    ]


@checks.register("django_cfg")
def check_folder_extensions(app_configs: Any, **kwargs: Any) -> list[checks.CheckMessage]:
    """django_cfg.E082: something in the project's ``extensions/`` folder is broken. The loader skips it and goes on."""
    from django_cfg.core.state import get_current_config

    from . import get_extension_loader

    if (config := get_current_config()) is None:
        return []
    found = get_extension_loader(base_path=config.base_dir).scanner.discover_all()
    names = {ext.name for ext in found}
    return [
        checks.Error(f"extensions/{ext.type}s/{ext.name}: {problem}", hint="It is skipped or runs in part.", id="django_cfg.E082")
        for ext in found
        for problem in _folder_problems(ext, names, config)
    ]


def _folder_problems(ext: Any, names: set[str], config: Any) -> list[str]:
    from .urls import discover_url_modules

    if not ext.is_valid:
        return list(ext.errors)
    problems = [f"requires the extension {name!r}, which is not there" for name in ext.manifest.requires if name not in names]
    if wanted := ext.manifest.min_djangocfg_version:
        from packaging.version import InvalidVersion, Version

        from django_cfg import __version__

        try:
            if Version(__version__) < Version(wanted):
                problems.append(f"requires django-cfg {wanted} or later, this is {__version__}")
        except InvalidVersion:
            problems.append(f"min_djangocfg_version {wanted!r} is no version")
    modules = [m for m, _, _ in discover_url_modules(ext.name, ext.type, config.base_dir)] if ext.manifest.url_prefix else []
    if ext.type == "app":
        modules.append(f"extensions.apps.{ext.name}.__cfg__")
    for module in modules:
        try:
            importlib.import_module(module)
        except Exception as exc:  # noqa: BLE001 - any failure here is a part that silently does not work
            if isinstance(exc, ModuleNotFoundError) and exc.name == module:
                continue  # the older __manifest__.py has no __cfg__.py
            problems.append(f"{module} does not load: {type(exc).__name__}: {exc}")
    return problems
