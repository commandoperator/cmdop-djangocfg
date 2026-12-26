"""Does an extension work in a project that is not its own? One call in the package's tests::

    from django_cfg.testing.embed import embed_extension

    def test_embeds(tmp_path):
        host = embed_extension("acme_desk:DeskExtension", {"sales": False}, workdir=tmp_path)
        assert "desk/public/tickets/" in host.routes

It makes an empty host project in ``workdir`` and runs, in a process of its own: ``check``, ``makemigrations --check`` for the extension's
apps, ``migrate`` on an empty database, and the list of routes. Whatever fails raises ``EmbedError`` with the output. Call it once for
each combination of settings the package allows.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any

_MARK = "DJANGO_CFG_EMBED:"

_SETTINGS = '''
import importlib, json, os
from django_cfg import DatabaseConfig, DjangoConfig, DjangoRQConfig, RQQueueConfig

_spec = json.loads(os.environ["EMBED_SPEC"])
_module, _, _name = _spec["extension"].partition(":")
_extension = getattr(importlib.import_module(_module), _name)(**_spec["settings"])


class HostConfig(DjangoConfig):
    project_name: str = "Embed host"
    secret_key: str = "embed-host-" + "k" * 50
    env_mode: str = "test"
    root_urlconf: str = "embed_host_urls"
    databases: dict = {"default": DatabaseConfig.from_url(url=_spec["database_url"])}
    extensions: list = [_extension]


_rq = {"django_rq": DjangoRQConfig(enabled=False, redis_db=0, queues=[RQQueueConfig(queue=q) for q in _spec["queues"]])}
config = HostConfig(**_rq)
globals().update(config.get_all_settings())
'''

_URLS = '''
from django_cfg import add_django_cfg_urls

urlpatterns = add_django_cfg_urls([])
'''

_RUN = '''
import json
import django
django.setup()
from django.apps import apps
from django.core.management import call_command
from django.urls import URLResolver, get_resolver
from django_cfg.extensions.runtime import listed_extensions

ext = listed_extensions()[0]
call_command("check")
entries = set(ext.apps())
labels = [c.label for c in apps.get_app_configs() if {c.name, f"{type(c).__module__}.{type(c).__qualname__}"} & entries]
if labels:
    call_command("makemigrations", *labels, check=True, dry_run=True)
call_command("migrate", verbosity=0, interactive=False)


def walk(patterns, before=""):
    for p in patterns:
        here = before + str(p.pattern)
        if isinstance(p, URLResolver):
            yield from walk(p.url_patterns, here)
        else:
            yield here


routes = [r for r in walk(get_resolver().url_patterns) if r.startswith(ext.mount + "/")]
print("%s" + json.dumps({"routes": routes, "labels": labels}))
''' % _MARK


class EmbedError(AssertionError):
    """The extension does not work in an empty host; the message is the reason, then the host's output."""


@dataclass(frozen=True)
class EmbeddedHost:
    routes: list[str]
    """Every route under the extension's mount."""
    labels: list[str]
    """App labels the extension brought."""
    output: str


def embed_extension(
    extension: str,
    settings: dict[str, Any] | None = None,
    *,
    workdir: Path | str,
    database_url: str | None = None,
    queues: tuple[str, ...] = ("default",),
    env: dict[str, str] | None = None,
    timeout: float = 300,
) -> EmbeddedHost:
    """Run ``extension`` (``"module:Class"``) with ``settings`` in an empty host project.

    ``database_url``: an EMPTY database, it is migrated; by default an SQLite file in ``workdir``. An extension that needs PostgreSQL
    names one here. ``env`` is added to the environment; secrets are not needed, nothing is served.
    """
    folder = Path(workdir)
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "manage.py").touch()  # marks the project's folder
    (folder / "embed_host_settings.py").write_text(_SETTINGS)
    (folder / "embed_host_urls.py").write_text(_URLS)
    spec = {
        "extension": extension,
        "settings": settings or {},
        "database_url": database_url or f"sqlite:///{folder / 'embed.sqlite3'}",
        "queues": list(queues),
    }
    run = subprocess.run(
        [sys.executable, "-c", _RUN],
        cwd=folder,
        env={
            **os.environ,
            "PYTHONPATH": os.pathsep.join([str(folder), *(os.path.abspath(p) for p in sys.path if p)]),
            "DJANGO_SETTINGS_MODULE": "embed_host_settings",
            "EMBED_SPEC": json.dumps(spec),
            **(env or {}),
        },
        capture_output=True,
        text=True,
        timeout=timeout,
        check=False,
    )
    output = run.stdout + run.stderr
    line = next((x for x in run.stdout.splitlines() if x.startswith(_MARK)), None)
    if run.returncode or line is None:
        reason = next((x.strip() for x in reversed(run.stderr.splitlines()) if x.strip()), "no output")
        raise EmbedError(f"{reason}\n\n{extension} does not work in an empty host (exit {run.returncode}):\n{output[-6000:]}")
    return EmbeddedHost(output=output, **json.loads(line.removeprefix(_MARK)))


__all__ = ["EmbedError", "EmbeddedHost", "embed_extension"]
