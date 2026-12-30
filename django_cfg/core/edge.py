"""Who is the client, and did this request come through our edge.

The one place that reads `X-Forwarded-For`, `CF-Connecting-IP` and the socket peer. Every other reader (rate limits,
Axes through `REMOTE_ADDR`, login records, analytics, `request.geo`) asks here. Trust rules: `models/django/edge.py`.

Measured on a server of ours (2026-11-19): Django's socket peer is Traefik on a docker network and `X-Forwarded-For` ends with a
Cloudflare edge address. Code that took `X-Forwarded-For[0]` recorded the edge, not the visitor (every login row in
cmdop and mls for 90 days was a Cloudflare address).
"""

from __future__ import annotations

import hmac
import ipaddress
import logging
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import TYPE_CHECKING, Iterable, Optional, Tuple, Union

from .edge_ranges import CLOUDFLARE_IPV4, CLOUDFLARE_IPV6
from .visitor import VerifiedVisitor, verify_visitor

if TYPE_CHECKING:
    from django.http import HttpRequest

    from ..models.django.edge import EdgeConfig

logger = logging.getLogger(__name__)

IPAddress = Union[ipaddress.IPv4Address, ipaddress.IPv6Address]
IPNetwork = Union[ipaddress.IPv4Network, ipaddress.IPv6Network]

#: META key where RealIPMiddleware keeps the address that really connected.
PEER_META = "DJANGO_CFG_PEER_ADDR"
# A project whose own trusted server names the visitor sets this attribute in a middleware after RealIPMiddleware: keep the name.
_CACHE_ATTR = "_cfg_edge"
_VISITOR_CACHE_ATTR = "_cfg_verified_visitor"
RANGES_FILE = "cloudflare-ips.txt"


@dataclass(frozen=True, slots=True)
class Edge:
    """The resolved request edge. `trusted` means edge headers (`CF-*`) may be believed."""

    trusted: bool
    client_ip: str
    peer: str
    via: str  # cloudflare | secret | proxy | direct


def parse_ip(value: str) -> Optional[IPAddress]:
    """An address from a header token: strips spaces, brackets and a port; unwraps IPv4-mapped IPv6."""
    text = (value or "").strip().strip('"')
    if not text:
        return None
    if text.startswith("["):
        text = text[1:].split("]", 1)[0]
    elif text.count(":") == 1:  # IPv4 with a port
        text = text.split(":", 1)[0]
    try:
        ip = ipaddress.ip_address(text)
    except ValueError:
        return None
    if ip.version == 6 and ip.ipv4_mapped:
        return ip.ipv4_mapped
    return ip


@lru_cache(maxsize=16)
def _networks(cidrs: Tuple[str, ...]) -> Tuple[IPNetwork, ...]:
    return tuple(ipaddress.ip_network(c, strict=False) for c in cidrs)


def _in(ip: IPAddress, networks: Iterable[IPNetwork]) -> bool:
    return any(ip.version == n.version and ip in n for n in networks)


def ranges_cache_path() -> Path:
    """The cache file older releases wrote; read once, as a seed, when the database has no row yet."""
    from .utils.runtime_paths import resolve_cache_dir

    return resolve_cache_dir("edge", RANGES_FILE)


#: How often a process looks at the stored ranges again (seconds). Short: they decide the client IP.
RANGES_CHECK_INTERVAL_S = 60.0
#: The refreshed ranges are expected to be younger than this; ``check`` warns otherwise (django_cfg.W041).
RANGES_MAX_AGE_DAYS = 14

_ranges_slot = None


def _slot():
    global _ranges_slot
    if _ranges_slot is None:
        from ..apps.system.refreshed.store import KEY_EDGE_CLOUDFLARE, Slot

        _ranges_slot = Slot(KEY_EDGE_CLOUDFLARE, RANGES_CHECK_INTERVAL_S)
    return _ranges_slot


def _valid_cidrs(cidrs) -> Optional[Tuple[str, ...]]:
    try:
        lines = tuple(str(c).strip() for c in cidrs if str(c).strip())
        if len(lines) < 10:
            return None
        _networks(lines)
        return lines
    except (TypeError, ValueError):
        return None


@lru_cache(maxsize=1)
def _legacy_file_cidrs() -> Optional[Tuple[str, ...]]:
    """The ranges an older release wrote into the cache dir, if any (read once per process)."""
    try:
        path = ranges_cache_path()
        if not path.is_file():
            return None
        lines = [line.strip() for line in path.read_text().splitlines() if line.strip() and not line.startswith("#")]
    except OSError:
        return None
    cidrs = _valid_cidrs(lines)
    if cidrs is None:
        logger.warning("django-cfg edge: ignoring the refreshed Cloudflare ranges in %s; using the bundled copy", path)
    return cidrs


def ranges_source() -> Tuple[Tuple[str, ...], str]:
    """The ranges in use and where they came from: ``database``, ``cache file`` or ``bundled``.

    The stored row wins. A process holds it in memory and looks at the row again every
    ``RANGES_CHECK_INTERVAL_S`` in the background, so a refresh reaches running processes without a restart.
    """
    try:
        snap = _slot().get()
    except Exception:  # noqa: BLE001 - never let the store break client-IP resolution
        snap = None
    if snap is not None:
        cidrs = _valid_cidrs((snap.payload or {}).get("cidrs") or [])
        if cidrs:
            return cidrs, "database"
    legacy = _legacy_file_cidrs()
    if legacy:
        return legacy, "cache file"
    return CLOUDFLARE_IPV4 + CLOUDFLARE_IPV6, "bundled"


def cloudflare_networks() -> Tuple[IPNetwork, ...]:
    """Cloudflare's ranges as networks: the stored ones, else an old cache file, else the bundled copy."""
    return _networks(ranges_source()[0])


def refresh_cloudflare_ranges() -> int:
    """Fetch Cloudflare's published ranges and store them (the scheduled job and ``cfg_edge_ranges --refresh``).

    Raises on a failed fetch or a suspicious list; the stored ranges stay as they were and the error is recorded.
    Returns the number of ranges stored.
    """
    import json

    from ..apps.system.refreshed import store
    from . import egress

    try:
        with egress.urlopen(CLOUDFLARE_API, timeout=15) as response:
            result = json.load(response)["result"]
        cidrs = [str(c) for c in list(result["ipv4_cidrs"]) + list(result["ipv6_cidrs"])]
        for cidr in cidrs:
            ipaddress.ip_network(cidr)
        if len(cidrs) < 10:
            raise ValueError(f"refusing a suspiciously short list ({len(cidrs)} ranges)")
    except Exception as exc:
        store.record_error(store.KEY_EDGE_CLOUDFLARE, f"{type(exc).__name__}: {exc}")
        raise
    payload = {"cidrs": cidrs, "etag": str(result.get("etag", ""))}
    if not store.write(store.KEY_EDGE_CLOUDFLARE, payload):
        raise RuntimeError("the database is not available: the ranges were fetched but not stored")
    _slot().check()
    return len(cidrs)


CLOUDFLARE_API = "https://api.cloudflare.com/client/v4/ips"


def get_edge_config() -> "EdgeConfig":
    from ..models.django.edge import EdgeConfig
    from .state.registry import get_current_config

    config = get_current_config()
    edge = getattr(config, "edge", None) if config is not None else None
    return edge if edge is not None else _default_edge_config()


@lru_cache(maxsize=1)
def _default_edge_config() -> "EdgeConfig":
    from ..models.django.edge import EdgeConfig

    return EdgeConfig()


def _hops(meta) -> list:
    """Addresses from left (claimed client) to right (our socket peer). Unparseable tokens are dropped."""
    forwarded = [parse_ip(t) for t in (meta.get("HTTP_X_FORWARDED_FOR") or "").split(",")]
    peer = parse_ip(meta.get(PEER_META) or meta.get("REMOTE_ADDR") or "")
    return [ip for ip in forwarded if ip is not None] + ([peer] if peer is not None else [])


def resolve_edge(meta, config: Optional["EdgeConfig"] = None) -> Edge:
    """Resolve from a META mapping. Pure: no caching, no mutation (the secret header is removed by the middleware)."""
    config = config or get_edge_config()
    peer_raw = meta.get(PEER_META) or meta.get("REMOTE_ADDR") or ""
    peer_ip = parse_ip(peer_raw)
    peer = str(peer_ip) if peer_ip else ""

    if config.trust == "none":
        return Edge(False, peer, peer, "direct")

    proxies = _networks(tuple(config.trusted_proxies))
    hops = _hops(meta)
    # Walk right to left past our own proxies; `first` is the nearest address we do not run.
    first: Optional[IPAddress] = None
    first_at = -1
    for index in range(len(hops) - 1, -1, -1):
        if not _in(hops[index], proxies):
            first, first_at = hops[index], index
            break
    walked = str(first) if first is not None else (str(hops[0]) if hops else peer)

    if config.trust == "proxies":
        return Edge(False, walked, peer, "proxy" if walked != peer else "direct")

    connecting = parse_ip(meta.get("HTTP_CF_CONNECTING_IP") or "")
    if config.trust == "secret":
        secret = config.secret.get_secret_value() if config.secret else ""
        sent = meta.get("HTTP_" + config.secret_header.upper().replace("-", "_"), "")
        if secret and sent and hmac.compare_digest(sent.encode(), secret.encode()):
            return Edge(True, str(connecting) if connecting else walked, peer, "secret")
        return Edge(False, walked, peer, "proxy" if walked != peer else "direct")

    # trust == "cloudflare"
    if first is not None and _in(first, cloudflare_networks()):
        if connecting is None:  # no CF-Connecting-IP: the address Cloudflare appended, left of its edge
            connecting = hops[first_at - 1] if first_at > 0 else first
        return Edge(True, str(connecting), peer, "cloudflare")
    return Edge(False, walked, peer, "proxy" if walked != peer else "direct")


def get_edge(request: "HttpRequest") -> Edge:
    """The request's edge, resolved once and kept on the request."""
    cached = getattr(request, _CACHE_ATTR, None)
    if cached is None:
        cached = resolve_edge(request.META)
        try:
            setattr(request, _CACHE_ATTR, cached)
        except AttributeError:
            pass
    return cached


def get_client_ip(request) -> str:
    """The client address for a Django or DRF request (or anything with `.META`); "" when unknown."""
    inner = getattr(request, "_request", None)
    if inner is not None and hasattr(inner, "META"):
        request = inner
    if not hasattr(request, "META"):
        return ""
    return get_edge(request).client_ip


def get_verified_visitor(request) -> VerifiedVisitor | None:
    """Return only an authenticated server visitor claim, never a fallback.

    The visitor is not the connecting peer and does not confer authorization.
    Supports Django and DRF requests; the result is bound once per request.
    """
    inner = getattr(request, "_request", None)
    if inner is not None and hasattr(inner, "META"):
        request = inner
    if not hasattr(request, "META"):
        return None
    if not hasattr(request, _VISITOR_CACHE_ATTR):
        setattr(request, _VISITOR_CACHE_ATTR, verify_visitor(request.META, get_edge_config()))
    return getattr(request, _VISITOR_CACHE_ATTR)


def get_visitor_ip(request) -> str:
    """Explicit opt-in attribution: signed visitor IP or the legacy edge client."""
    visitor = get_verified_visitor(request)
    return str(visitor.ip) if visitor is not None else get_client_ip(request)


def get_verified_visitor_origin(request) -> str | None:
    """Public site attribution from the same verified visitor envelope.

    Not a CSRF check or a grant of site/tenant access. Consumers still apply
    their own site and authorization rules. Old version-1 claims have no origin.
    """
    visitor = get_verified_visitor(request)
    return visitor.origin if visitor is not None else None


def strip_secret_header(meta, config: Optional["EdgeConfig"] = None) -> None:
    """Remove the edge secret so views, logs and error reports never see it."""
    config = config or get_edge_config()
    meta.pop("HTTP_" + config.secret_header.upper().replace("-", "_"), None)


def bind_edge(request: "HttpRequest") -> Edge:
    """Resolve the edge once and make `REMOTE_ADDR` the client; the socket peer stays in `META[PEER_META]`.

    The one implementation behind `RealIPMiddleware` and the WebSocket handshake.
    """
    request.META.setdefault(PEER_META, request.META.get("REMOTE_ADDR", ""))
    edge = get_edge(request)
    config = get_edge_config()
    if config.visitor_secret is not None:
        get_verified_visitor(request)
        request.META.pop("HTTP_X_CLIENT_KEY", None)
    strip_secret_header(request.META, config)
    request.edge = edge
    if edge.client_ip:
        request.META["REMOTE_ADDR"] = edge.client_ip
    return edge


def meta_from_scope(scope) -> dict:
    """A Django `META` dict from an ASGI scope (http or websocket), built like `ASGIRequest` builds it.

    Edge resolution is not applied here: pass the result through `bind_edge` (or `resolve_edge`) as HTTP does.
    """
    client = scope.get("client") or ("", 0)
    server = scope.get("server") or ("", 0)
    meta = {
        "REQUEST_METHOD": scope.get("method", "GET"),
        "PATH_INFO": scope.get("path", "/"),
        "SCRIPT_NAME": scope.get("root_path", ""),
        "QUERY_STRING": (scope.get("query_string") or b"").decode("latin-1"),
        "REMOTE_ADDR": client[0] or "",
        "REMOTE_HOST": client[0] or "",
        "REMOTE_PORT": client[1] if len(client) > 1 else 0,
        "SERVER_NAME": server[0] or "",
        "SERVER_PORT": str(server[1]) if len(server) > 1 and server[1] is not None else "",
        "wsgi.url_scheme": "https" if scope.get("scheme") in ("https", "wss") else "http",
    }
    for raw_name, raw_value in scope.get("headers") or ():
        name = raw_name.decode("latin-1").upper().replace("-", "_")
        if name == "CONTENT_LENGTH":
            key = "CONTENT_LENGTH"
        elif name == "CONTENT_TYPE":
            key = "CONTENT_TYPE"
        else:
            key = "HTTP_" + name
        value = raw_value.decode("latin-1")
        if key == "HTTP_COOKIE":
            value = value.rstrip("; ")
            meta[key] = meta[key] + "; " + value if key in meta else value
        else:
            meta[key] = meta[key] + "," + value if key in meta else value
    return meta


__all__ = [
    "Edge", "PEER_META", "bind_edge", "cloudflare_networks", "get_client_ip", "get_edge", "meta_from_scope",
    "parse_ip", "resolve_edge", "VerifiedVisitor", "get_verified_visitor", "get_visitor_ip", "get_verified_visitor_origin",
]
