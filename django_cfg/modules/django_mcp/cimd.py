"""OAuth Client ID Metadata Documents (CIMD) for ``django_mcp`` OAuth.

The MCP authorization spec (2026-07-28) prefers CIMD over dynamic
registration: the client's ``client_id`` is an HTTPS URL, and the document at
that URL lists its ``redirect_uris``. Claude, ChatGPT and Codex use it when the
server metadata says ``client_id_metadata_document_supported``. Opt-in per
profile with ``MCPOAuthConfig.client_metadata_documents``.

Fetching a URL a caller chose is a server-side request, so it is guarded:

- ``https`` only, a real host name or a public IP, a path, no query, fragment
  or credentials, at most 2048 characters;
- every address the host resolves to must be globally routable (no loopback,
  private, link-local, reserved or multicast ranges), checked before the
  request; redirects are not followed;
- 6 s for the whole answer, 16 KiB at most, JSON only, never compressed;
- a few fetches per minute for one host and for one visitor;
- results are cached (``Cache-Control: max-age`` clamped to 1 min – 1 day,
  default 1 h); failures for 1 min so a bad URL cannot be used to hammer it.

Residual: DNS can change between the check and the connection (rebinding).
The window is one request, the response must still be a valid document whose
``client_id`` equals the URL, and nothing from it is returned to the caller
except through the redirect policy below.

The document only narrows what ``allowed_redirect`` already permits: a
``redirect_uri`` must be listed in the document AND be a known client's
callback or loopback. Loopback URIs match on any port (RFC 8252 §7.3): Claude
Code declares ``http://localhost/callback`` and listens on a random port.
"""

from __future__ import annotations

import hashlib
import ipaddress
import json
import logging
import re
import socket
import threading
import time
from typing import Callable, Optional
from urllib.parse import urlparse

logger = logging.getLogger(__name__)

MAX_URL = 2048
MAX_BYTES = 16 * 1024
TIMEOUT = 5.0
DEADLINE = 6.0  # whole download, headers included: a server sending one byte at a time cannot hold a worker
TTL_DEFAULT, TTL_MIN, TTL_MAX, TTL_FAILURE = 3600, 60, 86400, 60
# Documents fetched per host and per minute (cache misses only): a caller varying the path cannot turn
# the open authorize endpoint into a request generator against one host.
FETCHES_PER_HOST_PER_MINUTE = 10
# And per visitor: whoever has a wildcard domain has as many hosts as they like.
FETCHES_PER_VISITOR_PER_MINUTE = 20
MAX_DOCUMENT_REDIRECTS = 10
_LOOPBACK = {"localhost", "127.0.0.1", "[::1]", "::1"}
_MISS = {"ok": False}


def is_metadata_url(client_id: object) -> bool:
    """Whether ``client_id`` has the shape of a metadata document URL (no network)."""
    if not isinstance(client_id, str) or len(client_id) > MAX_URL:
        return False
    try:
        url = urlparse(client_id)
    except ValueError:
        return False
    try:
        url.port  # raises ValueError for a non-numeric or out-of-range port
    except ValueError:
        return False
    return (
        url.scheme == "https"
        and bool(url.hostname)
        and url.path not in ("", "/")
        and not url.query
        and not url.fragment
        and url.username is None
        and url.password is None
        and "/./" not in url.path + "/"
        and "/../" not in url.path + "/"
    )


def _public(address: str) -> bool:
    ip = ipaddress.ip_address(address.split("%", 1)[0])
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    return ip.is_global and not ip.is_multicast


def _resolve(host: str, port: int) -> list[str]:
    return [info[4][0] for info in socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)]


def host_is_public(host: str, port: int = 443, resolve: Optional[Callable[[str, int], list[str]]] = None) -> bool:
    resolve = resolve or _resolve
    try:
        addresses = resolve(host, port)
    except (OSError, UnicodeError):
        return False
    try:
        return bool(addresses) and all(_public(a) for a in addresses)
    except ValueError:
        return False


def _download(url: str) -> tuple[int, dict, bytes]:
    """GET without redirects; reads at most ``MAX_BYTES + 1`` bytes, and the caller waits ``DEADLINE`` seconds at most.

    httpx limits each read, not the whole answer, and a server that sends its headers byte by byte is never past them.
    So the request runs in a thread of its own; past the deadline its socket is shut down, which ends that thread too
    (closing the client does not: the read in progress goes on for as long as bytes come).
    """
    import httpx

    from django_cfg.core import egress
    from django_cfg.core.utils.background import own_connections

    client = httpx.Client(timeout=TIMEOUT, follow_redirects=False, **{"trust_env": False, **egress.httpx_kwargs(url)})
    outcome: dict = {}
    streams: list = []

    def opened(event: str, info: dict) -> None:
        stream = info.get("return_value")
        if hasattr(stream, "get_extra_info"):  # connected, then wrapped in TLS
            streams.append(stream)
            if outcome.get("late"):
                cut()

    def cut() -> None:
        for stream in list(streams):
            try:
                stream.get_extra_info("socket").shutdown(socket.SHUT_RDWR)
            except (OSError, AttributeError):  # gone already
                pass

    def run() -> None:
        try:
            outcome["answer"] = _read(client, url, opened)
        except Exception as exc:  # handed to the caller below
            outcome["error"] = exc
        finally:
            client.close()

    reader = threading.Thread(target=own_connections(run), name="mcp-client-document", daemon=True)
    reader.start()
    reader.join(DEADLINE)
    if "answer" in outcome:
        return outcome["answer"]
    if "error" in outcome:
        raise outcome["error"]
    outcome["late"] = True
    cut()
    raise TimeoutError("metadata document download exceeded the deadline")


def _read(client, url: str, opened: Callable[[str, dict], None]) -> tuple[int, dict, bytes]:
    # Asked for uncompressed and read as sent: a few KiB can unpack to hundreds of MiB before a size check sees them.
    headers = {"Accept": "application/json", "Accept-Encoding": "identity"}
    with client.stream("GET", url, headers=headers, extensions={"trace": opened}) as response:
        if response.headers.get("content-encoding", "identity").strip().lower() not in ("", "identity"):
            raise ValueError("metadata document came compressed")
        body = b""
        for chunk in response.iter_raw():
            body += chunk
            if len(body) > MAX_BYTES:
                break
        return response.status_code, {k.lower(): v for k, v in response.headers.items()}, body


def _ttl(headers: dict) -> int:
    cache_control = headers.get("cache-control", "")
    if re.search(r"\b(no-store|no-cache)\b", cache_control):
        return TTL_MIN
    match = re.search(r"\bmax-age=(\d+)", cache_control)
    seconds = int(match.group(1)) if match else TTL_DEFAULT
    return max(TTL_MIN, min(TTL_MAX, seconds))


def parse_document(client_id: str, status: int, headers: dict, body: bytes, allowed: Callable[[str], bool]) -> Optional[dict]:
    """``{"uris", "name"}`` from a fetched document, or ``None`` when it is not acceptable."""
    if status != 200 or len(body) > MAX_BYTES:
        return None
    if "json" not in headers.get("content-type", ""):
        return None
    try:
        doc = json.loads(body)
    except ValueError:
        return None
    if not isinstance(doc, dict) or doc.get("client_id") != client_id:
        return None
    # Public client: we advertise only "none". A document may prefer another method (ChatGPT's says
    # private_key_jwt) as long as it also lists "none" as supported; a shared secret is never accepted.
    method = doc.get("token_endpoint_auth_method", "none")
    supported = doc.get("token_endpoint_auth_methods_supported")
    if "client_secret" in doc or not (
        method == "none"
        or (isinstance(supported, list) and "none" in supported and not str(method).startswith("client_secret"))
    ):
        return None
    uris = doc.get("redirect_uris")
    if not isinstance(uris, list) or not uris or len(uris) > MAX_DOCUMENT_REDIRECTS:
        return None
    if not all(isinstance(u, str) for u in uris):
        return None
    usable = [u for u in uris if allowed(u)]
    if not usable:
        return None
    name = doc.get("client_name")
    host = urlparse(client_id).hostname or ""
    name = name.strip()[:80] if isinstance(name, str) and name.strip() else host
    return {"typ": "client", "uris": usable, "name": name, "cimd": True}


def client_from_document(
    client_id: str,
    allowed: Callable[[str], bool],
    download: Optional[Callable[[str], tuple[int, dict, bytes]]] = None,
    resolve: Optional[Callable[[str, int], list[str]]] = None,
    visitor: str = "",
) -> Optional[dict]:
    """The client a metadata document describes; cached. ``None`` for anything unusable. ``visitor``: the address that asks."""
    from django.core.cache import cache

    download = download or _download
    resolve = resolve or _resolve

    if not is_metadata_url(client_id):
        return None
    key = "django_cfg.mcp.oauth.cimd." + hashlib.sha256(client_id.encode()).hexdigest()
    try:
        cached = cache.get(key)
    except Exception:
        cached = None
    if isinstance(cached, dict):
        return cached.get("client") if cached.get("ok") else None

    url = urlparse(client_id)
    client, ttl = None, TTL_FAILURE
    if visitor and not _fetch_budget(f"visitor {visitor}", FETCHES_PER_VISITOR_PER_MINUTE):
        logger.warning("MCP OAuth: one visitor asked for too many metadata documents; refused")
        return None
    if not _fetch_budget(url.hostname, FETCHES_PER_HOST_PER_MINUTE):
        logger.warning("MCP OAuth: metadata document fetches for %s over budget; refused", url.hostname)
        return None
    if host_is_public(url.hostname, url.port or 443, resolve):
        try:
            status, headers, body = download(client_id)
        except Exception as exc:  # network, TLS, timeout
            logger.info("MCP OAuth: metadata document %s not fetched: %s", url.hostname, type(exc).__name__)
        else:
            client = parse_document(client_id, status, headers, body, allowed)
            if client:
                ttl = _ttl(headers)
    else:
        logger.warning("MCP OAuth: metadata document host %s is not public; refused", url.hostname)
    try:
        cache.set(key, {"ok": True, "client": client} if client else _MISS, ttl)
    except Exception as exc:  # a cache outage must not block sign-in; the next request fetches again
        logger.debug("MCP OAuth: metadata document not cached: %s", type(exc).__name__)
    return client


def _fetch_budget(who: str, limit: int) -> bool:
    """True while this host or visitor has fetches left in the current minute (fails open on a cache outage)."""
    from django.core.cache import cache

    key = f"django_cfg.mcp.oauth.cimd.budget.{hashlib.sha256(who.lower().encode()).hexdigest()}.{int(time.time() // 60)}"
    try:
        cache.add(key, 0, 120)
        return cache.incr(key) <= limit
    except Exception:
        return True


def redirect_matches(registered: list[str], uri: str) -> bool:
    """Exact match, or the same loopback URI on another port (RFC 8252 §7.3)."""
    if uri in registered:
        return True
    try:
        want = urlparse(uri)
        if want.scheme != "http" or (want.hostname or "").lower() not in _LOOPBACK:
            return False
        for candidate in registered:
            have = urlparse(candidate)
            if (
                have.scheme == "http"
                and (have.hostname or "").lower() == (want.hostname or "").lower()
                and have.path == want.path
                and have.query == want.query
            ):
                return True
    except ValueError:
        return False
    return False
