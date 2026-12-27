"""An extension: a product part (Django apps, tables, routes, jobs) installed as a Python package.

The package writes one class, the host names it in its config::

    class DeskExtension(Extension):              # in the package
        name = "desk"
        requires_djangocfg = ">=2.4.262,<3"

        sales: bool = True                       # a setting of the host

        def apps(self):
            return ["acme_desk.contacts", *(["acme_desk.sales"] if self.sales else [])]

        def routes(self):
            return [ExtensionRoute("public/", "acme_desk.urls_public")]

    extensions: list[Extension] = [DeskExtension(sales=False, mount="desk")]   # in the host's DjangoConfig

Nothing is found by itself: what is not listed is off. What is listed works, or the start stops with the extension's name and the
reason. Switching off never deletes: tables and migration records stay.

This module is imported with the config, before Django is set up: no models, no settings here, and none at the top of the package's own
module with the class.
"""

from __future__ import annotations

import importlib.util
import os
import re
from collections.abc import Iterable
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Any, ClassVar, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator

from django_cfg.core.exceptions import ConfigurationError

if TYPE_CHECKING:
    from django_cfg.core.base.config_model import DjangoConfig

_NAME = re.compile(r"[a-z][a-z0-9_]*")
_MOUNT = re.compile(r"[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*")


@dataclass(frozen=True)
class ExtensionRoute:
    """A urlconf published at ``<mount>/<path>``. What no route names is not published."""

    path: str
    """Below the mount, with a slash at the end; ``""`` is the mount itself."""
    urlconf: str
    """Dotted path of a module with ``urlpatterns``."""
    group: str | None = None
    """The client group (``client_groups()``) whose schema page shows these routes."""


@dataclass(frozen=True)
class ExtensionSecret:
    """A secret by name. The value is in the variable ``name``, or in the file that the variable ``<name>_FILE`` names."""

    name: str
    required: bool = True

    def read(self) -> str | None:
        """The value, or None. A file that is named and cannot be read counts as missing."""
        if value := os.environ.get(self.name):
            return value
        if not (path := os.environ.get(f"{self.name}_FILE")):
            return None
        try:
            return Path(path).read_text().strip() or None
        except (OSError, UnicodeDecodeError):
            return None


class Extension(BaseModel):
    """Base class of an extension. Fields are settings of the host, class attributes are facts of the package."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    name: ClassVar[str] = ""
    """Short and unique: names the extension in errors, and is the default mount."""
    distribution: ClassVar[str] = ""
    """The package's name for the installer; tells the installed version."""
    requires_djangocfg: ClassVar[str] = ""
    """Versions of django-cfg it works with, as ``">=2.4.262,<3"``."""
    requires: ClassVar[tuple[str, ...]] = ()
    """Names of other extensions that must be on."""
    user_attributes: ClassVar[tuple[str, ...]] = ()
    """Fields and methods of the user model it uses; ``check`` stops when the host's model has not got one."""

    mount: str = Field(default="", validate_default=True, description="Path of its routes in the host (default: the extension's name)")
    admin: bool = Field(default=False, description="Show the extension's models in the host's admin")

    @field_validator("mount")
    @classmethod
    def _plain_mount(cls, value: str) -> str:
        if not (value := value.strip("/")):
            return cls.name
        if not _MOUNT.fullmatch(value):
            raise ValueError("mount is a plain path, for example 'desk' or 'api/desk'")
        return value

    # What the package brings. The methods read the settings, so an optional part or a role of the process is an `if` in them.

    def apps(self) -> list[str]:
        """Entries of INSTALLED_APPS. The same in every process of one installation: relations and migrations need them all."""
        return []

    def routes(self) -> list[ExtensionRoute]:
        return []

    def middleware(self) -> list[str]:
        """Dotted paths, added after the middleware of django-cfg."""
        return []

    def schedules(self) -> list[Any]:
        """``RQScheduleConfig`` entries for the host's queues."""
        return []

    def client_groups(self) -> list[Any]:
        """``OpenAPIGroupConfig`` entries for the host's generated clients."""
        return []

    def enum_names(self) -> dict[str, Any]:
        """Names for the package's closed lists in the host's API schema, as in ``SpectacularConfig.enum_name_overrides``: ``{"DeskStateEnum":
        "acme_desk.models.DeskState"}``. Without them one unclear name stops the host's client generator. A name the host sets itself wins."""
        return {}

    def secrets(self) -> list[ExtensionSecret]:
        """The secrets this process needs. With roles: only those of this role."""
        return []

    # For the package's own code.

    @classmethod
    def current(cls) -> Self:
        """This extension as the host configured it; ConfigurationError when it is not listed."""
        if (extension := cls.current_or_none()) is None:
            raise ConfigurationError(f"extension {cls.name!r} is not in DjangoConfig.extensions")
        return extension

    @classmethod
    def current_or_none(cls) -> Self | None:
        """The same, and None when it is not listed: for a package that also runs as a project of its own."""
        from django_cfg.core.state import get_current_config

        for extension in getattr(get_current_config(), "extensions", None) or []:
            if isinstance(extension, cls):
                return extension
        return None

    def secret(self, name: str) -> str:
        """The value of a declared secret; ConfigurationError when it is missing."""
        declared = next((s for s in self.secrets() if s.name == name), None)
        if declared is None:
            raise ConfigurationError(f"extension {self.name!r}: secret {name!r} is not among its secrets()")
        if (value := declared.read()) is None:
            raise ConfigurationError(f"extension {self.name!r}: secret {name} is missing (set {name} or {name}_FILE)")
        return value

    def missing_secrets(self) -> list[str]:
        return [s.name for s in self.secrets() if s.required and s.read() is None]

    def require_secrets(self) -> None:
        """For a command that runs for long (a poller, a sender): call it first. Web processes do it by themselves."""
        if missing := self.missing_secrets():
            raise ConfigurationError(
                f"extension {self.name!r}: missing secrets: {', '.join(missing)}",
                suggestions=["Set each as a variable, or name its file in <NAME>_FILE"],
            )

    def installed_version(self) -> str | None:
        from importlib.metadata import PackageNotFoundError, version

        try:
            return version(self.distribution) if self.distribution else None
        except PackageNotFoundError:
            return None


def verify_extensions(config: DjangoConfig) -> None:
    """Everything that can be known before Django starts. Raises ConfigurationError; never logs and goes on."""
    seen: set[str] = set()
    mounts: dict[str, str] = {}
    enums: dict[str, str] = {}
    names = {e.name for e in config.extensions}
    for ext in config.extensions:
        if type(ext) is Extension or not _NAME.fullmatch(ext.name):
            raise ConfigurationError(f"extension {type(ext).__name__}: `name` must be a short lower-case name, got {ext.name!r}")
        if ext.name in seen:
            raise ConfigurationError(f"extension {ext.name!r} is listed twice")
        seen.add(ext.name)
        _verify_version(ext)
        if missing := [n for n in ext.requires if n not in names]:
            raise _broken(ext, f"needs the extension {', '.join(map(repr, missing))}, which is not in the list")

        for app in _call(ext, "apps", str):
            if not _importable(app):
                raise _broken(ext, f"its app {app!r} cannot be found")
        for path in _call(ext, "middleware", str):
            if not _importable(path):
                raise _broken(ext, f"its middleware {path!r} cannot be found")
        _call(ext, "secrets", ExtensionSecret)

        for enum in _call(ext, "enum_names", str):
            if enum in enums:
                raise _broken(ext, f"its enum name {enum!r} is taken by {enums[enum]!r}")
            enums[enum] = ext.name

        groups = {getattr(g, "name", None) for g in _call(ext, "client_groups")}
        paths: set[str] = set()
        for route in _call(ext, "routes", ExtensionRoute):
            if route.path.startswith("/") or (route.path and not route.path.endswith("/")):
                raise _broken(ext, f"route {route.path!r}: a path has no slash before it and one after it")
            if route.path in paths:
                raise _broken(ext, f"route {route.path!r} is listed twice")
            if route.group is not None and route.group not in groups:
                raise _broken(ext, f"route {route.path!r}: no client group {route.group!r} in client_groups()")
            if not _importable(route.urlconf):
                raise _broken(ext, f"route {route.path!r}: {route.urlconf!r} cannot be found")
            paths.add(route.path)
        if paths:
            if ext.mount in mounts:
                raise _broken(ext, f"its mount {ext.mount!r} is taken by {mounts[ext.mount]!r}")
            mounts[ext.mount] = ext.name
        _verify_schedules(ext, config)


def _verify_version(ext: Extension) -> None:
    if not ext.requires_djangocfg:
        return
    from packaging.specifiers import InvalidSpecifier, SpecifierSet

    from django_cfg import __version__

    try:
        wanted = SpecifierSet(ext.requires_djangocfg)
    except InvalidSpecifier:
        raise _broken(ext, f"requires_djangocfg={ext.requires_djangocfg!r} is no version range") from None
    if not wanted.contains(__version__, prereleases=True):
        raise _broken(ext, f"works with django-cfg {ext.requires_djangocfg}, this is {__version__}")


def _verify_schedules(ext: Extension, config: DjangoConfig) -> None:
    schedules = _call(ext, "schedules")
    if not schedules:
        return
    if config.django_rq is None:
        raise _broken(ext, "it has scheduled jobs, and DjangoConfig.django_rq is not set: they would never run")
    queues = {q.queue for q in config.django_rq.queues}
    for schedule in schedules:
        if schedule.queue not in queues:
            raise _broken(ext, f"job {schedule.func!r} goes to the queue {schedule.queue!r}, which the project has not got")


def _broken(ext: Extension, why: str) -> ConfigurationError:
    return ConfigurationError(f"extension {ext.name!r}: {why}")


def _call(ext: Extension, method: str, kind: type | None = None) -> list[Any]:
    try:
        found = list(getattr(ext, method)())
    except Exception as exc:
        raise _broken(ext, f"{method}() failed: {type(exc).__name__}: {exc}") from exc
    if kind and (wrong := next((x for x in found if not isinstance(x, kind)), None)) is not None:
        raise _broken(ext, f"{method}() returns {kind.__name__} entries, got {type(wrong).__name__}")
    return found


def _importable(path: str) -> bool:
    """A module, or an attribute of one (``pkg.apps.DeskConfig``). Found, not imported: Django is not up yet."""
    for candidate in (path, path.rpartition(".")[0]):
        try:
            if candidate and importlib.util.find_spec(candidate) is not None:
                # `pkg.missing` must not pass because `pkg` exists: only a CamelCase tail names an attribute.
                return candidate == path or path.rpartition(".")[2][:1].isupper()
        except (ImportError, ValueError):
            continue
    return False


def hidden_admin_apps(config: Any) -> set[str]:
    """INSTALLED_APPS entries whose models stay out of the admin: of extensions with ``admin=False``, and of nobody else."""
    extensions: Iterable[Extension] = getattr(config, "extensions", None) or []
    shown = set(getattr(config, "project_apps", None) or [])
    hidden: set[str] = set()
    for ext in extensions:
        (shown if ext.admin else hidden).update(ext.apps())
    return hidden - shown


__all__ = ["Extension", "ExtensionRoute", "ExtensionSecret", "hidden_admin_apps", "verify_extensions"]
