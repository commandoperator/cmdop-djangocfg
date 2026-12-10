"""Opt-in, server-only trust declaration for internal SSR public-origin attribution.

This is NOT generic proxy-header trust. The public web origin must be
registered to a Site and the internal Django Host must be an exact member.
"""

from __future__ import annotations

import re
from typing import Optional, Tuple
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field, SecretStr, model_validator


_HOST = re.compile(r"^[a-z0-9][a-z0-9.-]*(?::[0-9]{1,5})?$")


class SSRBridgeConfig(BaseModel):
    """Only explicitly enabled server-to-server GET/HEAD rendering may rebind Host."""

    model_config = ConfigDict(extra="forbid", frozen=True)
    enabled: bool = False
    secret: Optional[SecretStr] = Field(default=None, repr=False, exclude=True)
    internal_hosts: Tuple[str, ...] = ()
    path_prefixes: Tuple[str, ...] = ()
    max_age_seconds: int = Field(default=60, ge=5, le=300)

    @model_validator(mode="after")
    def valid(self) -> "SSRBridgeConfig":
        if not self.enabled:
            return self
        secret = self.secret.get_secret_value() if self.secret else ""
        if len(secret.encode("utf-8")) < 32:
            raise ValueError("SSR bridge needs a separate 32-byte server signing secret")
        if not self.internal_hosts or len(set(self.internal_hosts)) != len(self.internal_hosts):
            raise ValueError("SSR bridge needs exact internal Django Host values")
        for host in self.internal_hosts:
            if not _HOST.fullmatch(host) or any(ch in host for ch in ("..", "*")):
                raise ValueError("SSR bridge internal Host must be an exact DNS name and optional port")
            parsed = urlsplit("http://" + host)
            if parsed.port is not None and parsed.port > 65535:
                raise ValueError("SSR bridge internal Host port out of range")
        if not self.path_prefixes or len(set(self.path_prefixes)) != len(self.path_prefixes):
            raise ValueError("SSR bridge needs an explicit nonempty list of safe path prefixes")
        for path in self.path_prefixes:
            if (not path.startswith("/") or path == "/" or not path.endswith("/")
                    or "//" in path or "\\" in path or "%" in path
                    or any(segment in (".", "..") for segment in path.split("/"))
                    or any(ord(c) < 32 or ord(c) > 126 for c in path)):
                raise ValueError("SSR bridge path prefixes must be exact, ASCII, non-root directories")
        return self
