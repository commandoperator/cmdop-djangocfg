"""Sign MapKit JS tokens (ES256 JWT) for an allowed page origin."""

from __future__ import annotations

import time
from typing import Optional, Tuple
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


def sign_token(config: AppleMapsConfig, origin: str, *, now: Optional[int] = None) -> Tuple[str, int]:
    """A token for ``origin`` and its expiry (epoch seconds). The caller has checked the allow-list."""
    import jwt

    issued = int(time.time()) if now is None else now
    expires = issued + config.token_ttl_seconds
    token = jwt.encode(
        {"iss": config.team_id, "iat": issued, "exp": expires, "origin": origin},
        config.private_key.get_secret_value(),
        algorithm="ES256",
        headers={"kid": config.key_id, "typ": "JWT"},
    )
    return token, expires
