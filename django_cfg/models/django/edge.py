"""Which proxies in front of Django are trusted, and how a request proves it came through Cloudflare.

`core/edge.py` resolves every request against this once; the client IP (`REMOTE_ADDR` after `RealIPMiddleware`),
`request.geo`, rate limits, Axes and login records all read that result. A header is never trusted for its own sake.

- `trust="cloudflare"` (default): walk the hops from the socket peer leftwards through `X-Forwarded-For`, skipping
  `trusted_proxies` (our own Traefik/nginx on private networks). The first other hop must be a Cloudflare address;
  only then are `CF-Connecting-IP`, `CF-IPCountry` and the other `CF-*` headers believed.
- `trust="secret"`: a Cloudflare Transform Rule adds `X-Edge-Auth: <secret>`; Django compares it in constant time and
  removes it. Topology-proof (another proxy in front, Cloudflare Tunnel).
- `trust="proxies"`: no Cloudflare; the client is the first hop that is not a trusted proxy.
- `trust="none"`: the socket peer is the client; no header is believed.

`own_addresses` is the other side: the public addresses of the servers this project runs on (`core/own_address.py`).

Env: `EDGE__TRUST`, `EDGE__TRUSTED_PROXIES` and `EDGE__OWN_ADDRESSES` (comma-separated or JSON), `EDGE__SECRET`.
"""

from __future__ import annotations

import ipaddress
from typing import Annotated, Any, List, Literal, Optional

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

# Loopback, RFC 1918, carrier-grade NAT (Tailscale), link-local, IPv6 ULA: where our own proxies live.
DEFAULT_TRUSTED_PROXIES = [
    "127.0.0.0/8", "::1/128",
    "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16",
    "100.64.0.0/10",
    "169.254.0.0/16", "fe80::/10",
    "fc00::/7",
]

EdgeTrust = Literal["cloudflare", "secret", "proxies", "none"]


# The widest network that is still "our servers": a mistake here would close half the internet to them.
_WIDEST_OWN = {4: 24, 6: 48}


def _own_network(item: str) -> ipaddress.IPv4Network | ipaddress.IPv6Network:
    from django_cfg.core.public_address import is_public_address, plain_address

    write = 'write the public address of the server, like "<IPv4>" or "<IPv6 network>/64"'
    try:
        network = ipaddress.ip_network(item if "/" in item else str(plain_address(item)), strict=False)
    except ValueError:
        raise ValueError(f"edge.own_addresses: {item!r} is no address and no network; {write}") from None
    if network.prefixlen < _WIDEST_OWN[network.version]:
        raise ValueError(f"edge.own_addresses: {item!r} is wider than any server's own (at most /{_WIDEST_OWN[network.version]}); {write}")
    if not (is_public_address(str(network.network_address)) and is_public_address(str(network.broadcast_address))):
        raise ValueError(f"edge.own_addresses: {item!r} is not on the public internet, and inner addresses are refused anyway; {write}")
    return network


class EdgeConfig(BaseSettings):
    """Proxy trust for client IP and edge headers."""

    model_config = SettingsConfigDict(
        env_prefix="EDGE__",
        case_sensitive=False,
        validate_assignment=True,
        validate_default=True,
        extra="forbid",
        hide_input_in_errors=True,
    )

    trust: EdgeTrust = Field(
        default="cloudflare",
        description="How a request proves it came through the edge: cloudflare (hop check), secret, proxies, none",
    )

    trusted_proxies: Annotated[List[str], NoDecode] = Field(
        default_factory=lambda: list(DEFAULT_TRUSTED_PROXIES),
        description=(
            "CIDRs of our own proxies between the edge and Django. They are skipped when walking X-Forwarded-For. "
            "A client inside one of them is trusted to name another address, so keep it to networks you run."
        ),
    )

    secret: Optional[SecretStr] = Field(
        default=None,
        description="Value of X-Edge-Auth for trust='secret' (set by a Cloudflare Request Header Transform Rule)",
    )

    secret_header: str = Field(
        default="X-Edge-Auth",
        description="Header that carries the secret for trust='secret'",
    )

    visitor_secret: Optional[SecretStr] = Field(
        default=None,
        description="Separate HMAC secret for the optional server-issued X-Client-Key visitor claim",
    )

    visitor_sources: Annotated[List[str], NoDecode] = Field(
        default_factory=list,
        description="Explicit socket-peer CIDRs permitted to sign visitors; no default trust",
    )

    own_addresses: Annotated[List[str], NoDecode] = Field(
        default_factory=list,
        description=(
            "Public addresses of the servers this project runs on, IPv4 and IPv6, single or as networks (an IPv6 server mostly has a /64). A container cannot "
            "know them. A URL that somebody else chose is never requested from them: a neighbour on the machine may trust it. In production the web "
            "reader of agents opens nothing while this is empty"
        ),
    )

    @model_validator(mode="after")
    def _visitor_pair(self):
        if (self.visitor_secret is not None) != bool(self.visitor_sources):
            raise ValueError("edge signed visitors require both secret and source CIDRs")
        if self.visitor_secret is not None and len(self.visitor_secret.get_secret_value().encode()) < 32:
            raise ValueError("edge visitor secret needs at least 32 bytes")
        if any(ipaddress.ip_network(c, strict=False).prefixlen == 0 for c in self.visitor_sources):
            raise ValueError("edge visitor sources must not trust every address")
        return self

    @field_validator("trusted_proxies", "visitor_sources", "own_addresses", mode="before")
    @classmethod
    def _split(cls, value: Any) -> Any:
        if isinstance(value, str):
            text = value.strip()
            if text.startswith("["):
                import json

                return json.loads(text)
            return [part.strip() for part in text.split(",") if part.strip()]
        return value

    @field_validator("trusted_proxies", "visitor_sources")
    @classmethod
    def _validate(cls, value: List[str]) -> List[str]:
        for item in value:
            try:
                ipaddress.ip_network(item, strict=False)
            except ValueError as exc:
                raise ValueError(f"edge proxy/visitor source is not a CIDR ({exc})") from exc
        return value

    @field_validator("own_addresses")
    @classmethod
    def _own(cls, value: List[str]) -> List[str]:
        return [str(_own_network(item)) for item in value]

    @field_validator("secret_header")
    @classmethod
    def _header(cls, value: str) -> str:
        if not value or any(c in value for c in " :\r\n"):
            raise ValueError("edge.secret_header must be a plain header name")
        return value
