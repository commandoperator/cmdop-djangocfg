"""Outbound HTTP egress: one explicit proxy for every call the framework makes to the internet.

Practice rule 10 (release/stages.md) puts Stage 2 and later behind an allow-list egress. Name its proxy once::

    DjangoConfig(..., egress=EgressConfig(proxy_url="http://egress:8888"))

Every framework client that reaches the internet (LLM providers and features, embeddings, MCP client metadata,
currency, geo, OAuth, IndexNow, CDN purge, the e-mail gateway, version checks) then goes through it, with ambient
``HTTP(S)_PROXY`` ignored. Internal addresses stay direct: a single-label host (a compose service such as ``api``),
``localhost``, a private or loopback IP literal, and every host in ``direct_hosts``.

Without ``egress`` nothing changes: clients behave as before (ambient proxy variables included, where they read
them). ``ChatProviderConfig.proxy_url`` overrides it for one chat connection.
"""

from __future__ import annotations

import ipaddress
from typing import List
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field, field_validator


def validate_proxy_url(value: str) -> str:
    """``http(s)://host:port`` without credentials, path, query or fragment; returns the normalised form."""
    try:
        parts = urlsplit(value)
        port = parts.port
    except ValueError as exc:
        raise ValueError("proxy_url must be http(s)://host:port") from exc
    if (parts.scheme not in ("http", "https") or not parts.hostname or port is None
            or parts.username is not None or parts.password is not None
            or parts.path not in ("", "/") or parts.query or parts.fragment or value != value.strip()):
        raise ValueError("proxy_url must be http(s)://host:port, without credentials, path, query or fragment")
    return f"{parts.scheme}://{parts.netloc}"


class EgressConfig(BaseModel):
    """The deployment's outbound proxy (HTTP CONNECT). See the module docstring."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    proxy_url: str = Field(description="Egress proxy, ``http(s)://host:port`` (e.g. ``http://egress:8888``)")
    direct_hosts: List[str] = Field(
        default_factory=list,
        description="Hosts reached without the proxy besides the automatic internal ones (exact names or ``.suffix``)",
    )
    blocks_private: bool = Field(
        default=False,
        description="The proxy itself refuses private, loopback, link-local and metadata addresses. Behind a proxy it alone sees where a name "
                    "leads, so without this word nothing that opens an address chosen by somebody else (the agents' web reader) works",
    )

    @field_validator("proxy_url")
    @classmethod
    def _proxy(cls, value: str) -> str:
        return validate_proxy_url(value)

    @field_validator("direct_hosts")
    @classmethod
    def _hosts(cls, value: List[str]) -> List[str]:
        out = []
        for host in value:
            host = host.strip().lower()
            if not host or "/" in host or ":" in host.strip("[]") and not _is_ip(host.strip("[]")):
                raise ValueError(f"direct_hosts takes host names or IPs, not URLs: {host!r}")
            out.append(host)
        return out

    def proxy_for(self, url_or_host: str | None) -> str | None:
        """The proxy for this destination, or None when it is internal / listed as direct."""
        if not url_or_host:
            return self.proxy_url
        host = (urlsplit(url_or_host).hostname if "//" in url_or_host else url_or_host).lower().strip("[]")
        if is_internal_host(host):
            return None
        for direct in self.direct_hosts:
            if host == direct or (direct.startswith(".") and host.endswith(direct)):
                return None
        return self.proxy_url


def _is_ip(host: str) -> bool:
    try:
        ipaddress.ip_address(host)
        return True
    except ValueError:
        return False


def is_internal_host(host: str) -> bool:
    """localhost, a single-label name (compose service), or a private/loopback/link-local IP literal."""
    host = host.lower().strip("[]")
    if host == "localhost" or host.endswith(".localhost") or "." not in host and not _is_ip(host):
        return True
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        return False
    return ip.is_private or ip.is_loopback or ip.is_link_local


__all__ = ["EgressConfig", "is_internal_host", "validate_proxy_url"]
