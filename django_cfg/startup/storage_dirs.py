"""Create STATIC_ROOT and MEDIA_ROOT at startup, best effort.

Settings import must not touch the disk: a read-only image or a fresh checkout imports settings before any directory
may be created (``collectstatic`` creates STATIC_ROOT itself; storage creates MEDIA_ROOT folders on save). Creating them
here only keeps WhiteNoise from warning about a missing STATIC_ROOT on a writable development tree.
"""

from __future__ import annotations

import logging
from pathlib import Path

logger = logging.getLogger(__name__)


def ensure_storage_dirs() -> None:
    from django.conf import settings

    for name in ("STATIC_ROOT", "MEDIA_ROOT"):
        value = getattr(settings, name, None)
        if not value:
            continue
        try:
            Path(value).mkdir(parents=True, exist_ok=True)
        except OSError as exc:
            logger.debug("django_cfg: %s %s not created (%s)", name, value, exc.strerror or type(exc).__name__)
