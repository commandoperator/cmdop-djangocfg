"""Sign MapKit JS tokens (ES256 JWT) for an allowed page origin."""

from __future__ import annotations

import os
import threading
import time
from typing import Any, Optional, Tuple
from urllib.parse import urlsplit

from django_cfg.models.api.apple_maps import AppleMapsConfig, normalize_origin


def get_apple_maps_config() -> Optional[AppleMapsConfig]:
    from django_cfg.core.state import get_current_config

    config = get_current_config()
    return getattr(config, "apple_maps", None) if config is not None else None


def request_origin(origin_header: str, referer: str) -> Optional[str]:
    """The page origin: ``Origin``, else the origin of ``Referer`` (a same-origin GET may send no ``Origin``)."""
    for value in (origin_header, referer):
        if not value or value == "null":
            continue
        parts = urlsplit(value)
        try:
            return normalize_origin(f"{parts.scheme}://{parts.netloc}")
        except ValueError:
            return None
    return None


class KeyUnavailable(Exception):
    """The .p8 file cannot be used. The message names the path and the reason, never the file's content."""


_lock = threading.Lock()
_cache: dict = {}  # path -> (mtime_ns, size, key): re-read when the owner replaces the file


def load_private_key(path: str) -> Any:
    """The EC P-256 key at ``path``, re-read when the file changes. Raises ``KeyUnavailable``."""
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec

    try:
        stat = os.stat(path)
    except FileNotFoundError:
        raise KeyUnavailable(f"{path} does not exist") from None
    except OSError as exc:
        raise KeyUnavailable(f"{path} cannot be read ({exc.strerror})") from None
    stamp = (stat.st_mtime_ns, stat.st_size)
    with _lock:
        cached = _cache.get(path)
        if cached is not None and cached[0] == stamp:
            return cached[1]
    try:
        with open(path, "rb") as handle:
            data = handle.read()
    except OSError as exc:
        raise KeyUnavailable(f"{path} cannot be read ({exc.strerror})") from None
    try:
        key = serialization.load_pem_private_key(data, password=None)
    except (ValueError, TypeError):
        raise KeyUnavailable(f"{path} is not a readable .p8 key") from None
    if not isinstance(key, ec.EllipticCurvePrivateKey) or key.curve.name != "secp256r1":
        raise KeyUnavailable(f"{path} is not an EC P-256 key (a MapKit JS key is)")
    with _lock:
        _cache[path] = (stamp, key)
    return key


def sign_token(config: AppleMapsConfig, origin: str, *, now: Optional[int] = None) -> Tuple[str, int]:
    """A token for ``origin`` and its expiry (epoch seconds). The caller has checked the allow-list.

    Raises ``KeyUnavailable`` when the key file cannot be used.
    """
    import jwt

    issued = int(time.time()) if now is None else now
    expires = issued + config.token_ttl_seconds
    token = jwt.encode(
        {"iss": config.team_id, "iat": issued, "exp": expires, "origin": origin},
        load_private_key(config.private_key_path),
        algorithm="ES256",
        headers={"kid": config.key_id, "typ": "JWT"},
    )
    return token, expires
