"""Apple Maps (MapKit JS): the key django-cfg signs short-lived tokens with.

One MapKit JS private key (``.p8``, its Key ID and the Team ID) is enough for every site of a project. A browser asks
``GET /cfg/maps/apple/token/`` and gets a token for its ``Origin`` when that origin is in ``allowed_origins``; the
``@djangocfg/widget-catalog-map`` widget does this with ``tokenUrl``. Hand-issued tokens keep working beside it.

The key text is a secret: read it from the project's secret store (for example ``/run/secrets/mapkit_p8``), never
from git. Without this config the endpoint answers 404.
"""

from __future__ import annotations

from typing import List
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator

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
    private_key: SecretStr = Field(description="The .p8 file's text (PEM). Read it from the secret store")
    allowed_origins: List[str] = Field(
        min_length=1,
        description=(
            "Exact page origins that may get a token, e.g. ['https://example.com', 'http://localhost:3000']. "
            "Required: the token is bound to the origin it is signed for."
        ),
    )
    token_ttl_seconds: int = Field(default=MAX_TOKEN_TTL_SECONDS, ge=60, le=MAX_TOKEN_TTL_SECONDS)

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

    @field_validator("private_key")
    @classmethod
    def _pem(cls, value: SecretStr) -> SecretStr:
        text = value.get_secret_value().strip()
        if "BEGIN PRIVATE KEY" not in text:
            raise ValueError("private_key must be the .p8 file's PEM text")
        from cryptography.hazmat.primitives import serialization
        from cryptography.hazmat.primitives.asymmetric import ec

        try:
            key = serialization.load_pem_private_key(text.encode(), password=None)
        except (ValueError, TypeError):
            raise ValueError("private_key is not a readable .p8 key") from None
        if not isinstance(key, ec.EllipticCurvePrivateKey) or key.curve.name != "secp256r1":
            raise ValueError("a MapKit JS key is an EC P-256 key")
        return SecretStr(text + "\n")
