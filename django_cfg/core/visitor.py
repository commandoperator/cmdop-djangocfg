"""Server-issued visitor identity, separate from transport/Cloudflare trust.

Wire contract shared with the Next.js API proxy and catalogue exposure.
This is attribution, not authentication, tenancy, entitlement or bot exemption.
"""

from __future__ import annotations

import base64
import binascii
import hmac
import ipaddress
import json
import re
from dataclasses import dataclass
from time import time
from typing import TYPE_CHECKING, Mapping, Protocol, Sequence
from urllib.parse import urlsplit

if TYPE_CHECKING:
    from .edge import IPAddress
    from pydantic import SecretStr

_SESSION = re.compile(r"[\x21-\x7e]{0,128}\Z")
_B64 = re.compile(r"[A-Za-z0-9_-]+\Z")
_HEADER = "HTTP_X_CLIENT_KEY"


class VisitorTrust(Protocol):
    """Configuration contract shared by edge and the existing exposure receiver."""
    @property
    def visitor_secret(self) -> SecretStr | None: ...

    @property
    def visitor_sources(self) -> Sequence[str]: ...


@dataclass(frozen=True, slots=True)
class VerifiedVisitor:
    ip: IPAddress
    session: str = ""
    verified_bot: bool = False
    asn: int | None = None
    origin: str | None = None


def _address(raw: object) -> IPAddress | None:
    # Unlike a general forwarded-header parser, signed claims contain an
    # address only, never a port, scope ID, integer or alternate syntax.
    if not isinstance(raw, str) or "%" in raw:
        return None
    try:
        ip = ipaddress.ip_address(raw)
        return getattr(ip, "ipv4_mapped", None) or ip
    except ValueError:
        return None


def _decode(value: str) -> bytes:
    if not _B64.fullmatch(value):
        raise ValueError("invalid base64url")
    raw = base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))
    if base64.urlsafe_b64encode(raw).decode().rstrip("=") != value:
        raise ValueError("noncanonical base64url")
    return raw


def _unique_claims(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate visitor claim")
        result[key] = value
    return result


def _origin(raw: object) -> str | None:
    """Bounded canonical HTTP(S) origin, not a URL or caller-selected tenant."""
    if not isinstance(raw, str) or not re.fullmatch(r"https?://[a-z0-9.\-:\[\]]{1,253}", raw):
        return None
    try:
        parsed = urlsplit(raw)
        if not parsed.hostname or parsed.username is not None or parsed.password is not None:
            return None
        port = parsed.port
        host = parsed.hostname
        if ":" in host:
            host = f"[{ipaddress.IPv6Address(host)}]"
        elif not re.fullmatch(r"[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?", host):
            return None
        if port is not None and port != (443 if parsed.scheme == "https" else 80):
            host += f":{port}"
        return raw if raw == f"{parsed.scheme}://{host}" else None
    except ValueError:
        return None


def verify_visitor(meta: Mapping[str, object], config: VisitorTrust, *, now: int | None = None) -> VerifiedVisitor | None:
    """Verify the HMAC and freshness against an explicitly trusted socket peer.

    Call with server-owned META, before any external ASGI/WSGI proxy-header
    rewriting. If RealIPMiddleware ran, its preserved peer is authoritative.
    No forwarded client address or CF/bot header can authorize this hop.
    """
    from .edge import PEER_META, _in, _networks

    secret = config.visitor_secret
    header = meta.get(_HEADER, "")
    if secret is None or not config.visitor_sources or not isinstance(header, str) or not header or len(header) > 1024:
        return None
    peer = _address(meta.get(PEER_META, meta.get("REMOTE_ADDR")))
    if peer is None or not _in(peer, _networks(tuple(config.visitor_sources))):
        return None
    try:
        payload, signature = header.split(".")
        digest = hmac.digest(secret.get_secret_value().encode(), payload.encode("ascii"), "sha256")
        if not hmac.compare_digest(digest, _decode(signature)):
            return None
        claims = json.loads(_decode(payload), object_pairs_hook=_unique_claims)
        if not isinstance(claims, dict) or set(claims) - {"v", "iat", "ip", "sid", "bot", "asn", "origin"}:
            return None
        issued = claims["iat"]
        clock = int(time()) if now is None else now
        if type(issued) is not int or not clock - 60 <= issued <= clock + 5 or type(claims["v"]) is not int or claims["v"] != 1:
            return None
        ip = _address(claims["ip"])
        sid, bot, asn = claims["sid"], claims["bot"], claims.get("asn")
        origin = _origin(claims.get("origin"))
        if (
            ("origin" in claims and origin is None)
            or ip is None or not isinstance(sid, str) or not _SESSION.fullmatch(sid) or type(bot) is not bool
            or (asn is not None and (type(asn) is not int or not 1 <= asn <= 4_294_967_295))
        ):
            return None
        return VerifiedVisitor(ip, sid, bot, asn, origin)
    except (UnicodeError, ValueError, TypeError, KeyError, AttributeError, binascii.Error, RecursionError):
        return None
