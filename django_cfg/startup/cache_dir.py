"""System check: in a container, django-cfg's cache dir must not be container-local.

The cache dir holds the LLM price catalogue (``manage.py llm_models_refresh``), response caches and the file cache.
Its default is the per-user cache dir, which in a container is under ``HOME`` (often ``/tmp``): every container keeps
its own copy, so the catalogue the scheduler refreshes never reaches the web process, and a recreate loses it.

``django_cfg.W060`` fires only in a container, only when neither ``DJANGO_CFG_CACHE_DIR`` nor ``DjangoConfig.cache_dir``
is set, and only when the resolved dir is under the temp dir or ``HOME``.
"""

from __future__ import annotations

import os
import tempfile
from pathlib import Path

from django.core.checks import Warning, register


def in_container() -> bool:
    return Path("/.dockerenv").exists() or Path("/run/.containerenv").exists() or bool(os.environ.get("KUBERNETES_SERVICE_HOST"))


def _under(path: Path, parent: Path) -> bool:
    try:
        path.resolve().relative_to(parent.resolve())
        return True
    except (ValueError, OSError):
        return False


def cache_dir_problem() -> str | None:
    """Why the cache dir is container-local, or ``None``."""
    from django_cfg.core.utils import runtime_paths as rp

    if os.environ.get(rp.ENV_CACHE_DIR, "").strip() or rp._config_cache_dir():
        return None
    root = rp.resolve_cache_dir()
    for label, parent in (("the temp dir", Path(tempfile.gettempdir())), ("HOME", Path.home())):
        if _under(root, parent):
            return f"{root} is under {label}"
    return None


@register()
def check_cache_dir(app_configs, **kwargs):
    if not in_container():
        return []
    problem = cache_dir_problem()
    if problem is None:
        return []
    return [Warning(
        f"django-cfg's cache dir is container-local ({problem}).",
        hint=(
            "Set DJANGO_CFG_CACHE_DIR (or DjangoConfig.cache_dir) to one volume mounted in the API, worker and "
            "scheduler containers, e.g. /app/.cache. Otherwise the LLM price catalogue that llm_models_refresh "
            "writes stays in the container that ran it, and a recreate loses it."
        ),
        id="django_cfg.W060",
    )]
