"""Apple Maps (MapKit JS): the key django-cfg signs short-lived tokens with.

One MapKit JS private key (``.p8``, its Key ID and the Team ID) is enough for every site of a project. A browser asks
``GET /cfg/maps/apple/token/`` and gets a token for its ``Origin`` when that origin is in ``allowed_origins``; the
``@djangocfg/widget-catalog-map`` widget does this with ``tokenUrl``. Hand-issued tokens keep working beside it.

The key is a secret and stays a file: the config holds only its path (for example ``/run/secrets/mapkit_p8``), and
django-cfg reads the file when it signs, never from git or the environment. A missing or unreadable file does not stop
the project: the endpoint answers 503 and ``manage.py check`` warns (``django_cfg.W064``). Without this config the
endpoint answers 404.
"""

from __future__ import annotations

import os
from typing import List
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

#: Apple accepts longer tokens; django-cfg keeps them short (MapKit asks again when one expires).
MAX_TOKEN_TTL_SECONDS = 1800


def normalize_origin(value: str) -> str:
    """``https://Example.com/`` → ``https://example.com``; anything that is not a bare http(s) origin raises."""
    parts = urlsplit(value.strip())
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise ValueError(f"not an origin: {value!r}")
    if parts.path not in ("", "/") or parts.query or parts.fragment or parts.username or parts.password:
        raise ValueError(f"an origin has no path, query or credentials: {value!r}")
    host = parts.hostname.lower()
    port = f":{parts.port}" if parts.port else ""
    return f"{parts.scheme}://{host}{port}"


class AppleMapsConfig(BaseModel):
    """MapKit JS token signing for the pages of this project."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    team_id: str = Field(min_length=10, max_length=10, description="Apple Developer Team ID (10 characters)")
    key_id: str = Field(min_length=10, max_length=10, description="Key ID of the MapKit JS key (10 characters)")
    private_key_path: str = Field(
        description=(
            "Absolute path of the .p8 file (PEM), outside the repository, e.g. /run/secrets/mapkit_p8. django-cfg "
            "reads it when it signs; the key itself is never in the config, the environment or git"
        ),
    )
    allowed_origins: List[str] = Field(
        min_length=1,
        description=(
            "Exact page origins that may get a token, e.g. ['https://example.com', 'http://localhost:3000']. "
            "Required: the token is bound to the origin it is signed for."
        ),
    )
    token_ttl_seconds: int = Field(default=MAX_TOKEN_TTL_SECONDS, ge=60, le=MAX_TOKEN_TTL_SECONDS)

    @model_validator(mode="before")
    @classmethod
    def _removed_private_key(cls, data):
        if isinstance(data, dict) and "private_key" in data:
            raise ValueError(
                "apple_maps.private_key was removed (django-cfg 2.4.221): keep the .p8 as a file outside the "
                "repository and set private_key_path to its absolute path, e.g. '/run/secrets/mapkit_p8'"
            )
        return data

    @field_validator("team_id", "key_id")
    @classmethod
    def _apple_id(cls, value: str) -> str:
        if not value.isalnum() or value.upper() != value:
            raise ValueError("Apple IDs are 10 upper-case letters and digits")
        return value

    @field_validator("allowed_origins")
    @classmethod
    def _origins(cls, values: List[str]) -> List[str]:
        return sorted({normalize_origin(v) for v in values})

    @field_validator("private_key_path")
    @classmethod
    def _key_path(cls, value: str) -> str:
        value = value.strip()
        if "BEGIN" in value or "\n" in value:
            raise ValueError("private_key_path is the .p8 file's path, not its text")
        if not os.path.isabs(value):
            raise ValueError("private_key_path must be an absolute path outside the repository")
        return value
