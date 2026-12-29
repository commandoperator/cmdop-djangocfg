"""One safe GET of an address that somebody else chose: the person, or a page.

What holds for every hop, redirects and robots.txt included: http(s) on port 80 or 443, no name or password in the address, no address that carries a
secret or a consent (``secret_path``), not a host of the project itself unless listed, every address of the name on the public internet, and the
connection goes to the very address that was checked. A name is resolved once for each request, so an answer that changes in between changes nothing.

``httpx`` and not ``httpx2``: it is a dependency of the package itself (``httpx2`` comes with pydantic-ai only), and ``core.egress`` and its test know it.
Its transport is used and not its client: a client writes the whole address into the log, keeps cookies, reads proxies from the environment.

The caller learns one ``Outcome``. ``not_allowed`` covers an inner address, a name that does not exist and a server that does not answer alike:
telling them apart would draw a map of our network. No log line holds more of an address than its host.
"""

from __future__ import annotations

import asyncio
import contextvars
import functools
import hashlib
import ipaddress
import logging
import re
import socket
import ssl
import zlib
from collections.abc import Callable, Iterable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from typing import Any, Literal

import httpcore
import httpx

from django_cfg.core import egress
from django_cfg.core.own_address import HOW_TO_SAY_IT, is_own_address, own_addresses_missing
from django_cfg.core.public_address import is_public_address
from django_cfg.core.utils.background import own_connections
from django_cfg.modules.django_llm.agent.chat.page import secret_path

from . import robots
from .text import MAX_BYTES, readable_type

logger = logging.getLogger(__name__)

AGENT = "django-cfg-reader"
USER_AGENT = f"{AGENT}/1 (+https://djangocfg.cmdop.ai)"
PORTS = {"http": 80, "https": 443}
MAX_ADDRESS = 2048
MAX_REDIRECTS = 3
ROBOTS_REDIRECTS = 5  # RFC 9309, 2.3.1.2
CALL_SECONDS = 10.0
MAX_HEAD = 256 * 1024  # before the body, answers "103" included
MAX_CHUNKS = 50_000
READ_BYTES = 8 * 1024
CONNECT_SECONDS = 3.0
LOOKUP_BEHIND_PROXY_SECONDS = 2.0
PACE_SECONDS = 1
ROBOTS_KEPT = 24 * 3600
ROBOTS_KEPT_SHORT = 300  # a site whose robots.txt fails is asked again soon

Kind = Literal["opened", "refused", "needs_script", "not_readable", "not_allowed", "too_slow"]


@dataclass(frozen=True)
class Outcome:
    """What came of an address. ``needs_script`` is never said here: it takes the page (``text.read``)."""

    kind: Kind
    status: int | None = None  # of ``refused``; None when robots.txt refused
    why: str = ""  # "robots", or of ``not_readable``: "type", "size", "packing", "broken", "redirects"
    host: str = ""  # the host that answered
    address: str = field(default="", repr=False)  # after redirects: links are relative to it
    content_type: str = ""
    body: bytes = field(default=b"", repr=False)


NOT_ALLOWED = Outcome("not_allowed")
_REDIRECT = {301, 302, 303, 307, 308}

# ── nothing of an address in a log ──

_QUIET: contextvars.ContextVar[bool] = contextvars.ContextVar("web_reader_quiet", default=False)


def _loud(record: logging.LogRecord) -> bool:
    return not _QUIET.get()


def _silence_transport() -> None:
    """httpcore logs headers at DEBUG, and a ``Location`` holds a whole address. Only this reader's requests are left out."""
    for name in ("connection", "http11", "http2", "proxy"):
        logging.getLogger(f"httpcore.{name}").addFilter(_loud)  # the same filter twice is once


# ── which address ──

_BAD = re.compile(r"[\x00-\x1f\x7f\\]")
# The last label starts with a letter: "2130706433", "127.1" and "0x7f.1" are numbers to a resolver. One label is a neighbour, not a site.
_NAME = re.compile(r"(?:[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?")
_EXTENSION = re.compile(r"[.;][^/]*")
_SECRET_QUERY = re.compile(r"code|key|otp|sig|(?:.*[_-])?(?:token|signature|password|secret|auth|apikey|api[_-]key)", re.IGNORECASE)


def _literal(host: str) -> str:
    """A numeric address in its one spelling, or "". ``::ffff:1.2.3.4`` is 1.2.3.4: else a host of ours has more names than we compare with."""
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        return ""
    return "" if "%" in host else str(getattr(ip, "ipv4_mapped", None) or ip)


def _target(address: str, *, typed: bool = False) -> httpx.URL | None:
    """The address as it will be asked for. One parser for the checks and for the request, so the two cannot disagree about the host."""
    if not isinstance(address, str) or len(address) > MAX_ADDRESS or _BAD.search(address.strip()):
        return None
    try:
        url = httpx.URL(address.strip()).copy_with(fragment=None)
        host = url.raw_host.decode("ascii").lower().removesuffix(".")
        if url.scheme not in PORTS or url.userinfo or (url.port is not None and url.port not in PORTS.values()):
            return None
        host = _literal(host) or host
        if not (_literal(host) or (len(host) <= 253 and _NAME.fullmatch(host))):
            return None
        url = url.copy_with(host=host)
    except (httpx.InvalidURL, ValueError, TypeError):
        return None
    return None if len(str(url)) > MAX_ADDRESS or _secret(url, typed=typed) else url


# Looks like a key and not like words: letters and digits mixed, a code of digits, or letters longer than any word.
_KEY = re.compile(r"(?=[A-Za-z]*\d)[A-Za-z0-9]{8,}|\d{6,}|[A-Za-z]{20,}")


def _secret(url: httpx.URL, *, typed: bool) -> bool:
    """A GET of such an address is a deed (confirm, unsubscribe) or gives a key away. Read as written and decoded, with what follows a dot or a semicolon and without.

    ``typed``: the person wrote it, and ``/docs/oauth`` is a page to read: a word in the path counts only beside something that looks like a key.
    """
    raw = url.raw_path.decode("ascii").split("?", 1)[0]
    query = url.params.multi_items()
    return (
        any((secret_path(path) or secret_path(_EXTENSION.sub("", path))) and (not typed or _KEY.search(path)) for path in (raw, url.path))
        or any(_SECRET_QUERY.fullmatch(name) or secret_path(name) or secret_path(value) for name, value in query)
    )


def _own(host: str) -> bool:
    """A host of this project: its sites may trust the server's own address."""
    return any(host == own or (own.startswith(".") and (host.endswith(own) or host == own[1:])) for own in _own_hosts())


def _own_hosts() -> set[str]:
    from django.conf import settings

    from django_cfg.core.site import derive_access
    from django_cfg.core.state.registry import get_current_config

    hosts = set(settings.ALLOWED_HOSTS) if settings.configured else set()
    config = get_current_config()
    if config is not None:
        hosts.update(derive_access(config).allowed_hosts)
    return {host.lower().strip("[]") for host in hosts if host != "*"}


def why_closed() -> str:
    """Why this process opens no page at all; ``""`` when it may."""
    if own_addresses_missing():
        return f"nobody has said which public addresses this server has: {HOW_TO_SAY_IT}"
    return "" if can_go_out() else "the egress proxy is not said to refuse inner addresses (EgressConfig.blocks_private)"


def can_go_out() -> bool:
    """False behind an egress proxy that is not said to refuse inner addresses: there the proxy looks the name up, and our check would be for show."""
    config = egress.config()
    return config is None or config.blocks_private


# ── where to ──

# A lookup cannot be stopped, and a stranger's name server decides how long it takes. So lookups are many, and nothing else waits in their queue.
_LOOKUPS = ThreadPoolExecutor(max_workers=32, thread_name_prefix="web-reader-name")
_THREADS = ThreadPoolExecutor(max_workers=8, thread_name_prefix="web-reader")


async def _in_thread(work: Callable[..., Any], *args: Any, pool: ThreadPoolExecutor = _THREADS) -> Any:
    return await asyncio.get_running_loop().run_in_executor(pool, functools.partial(work, *args))


def _lookup(host: str) -> list[str]:
    return list(dict.fromkeys(info[4][0] for info in socket.getaddrinfo(host, None, type=socket.SOCK_STREAM)))


def _this_machine(address: str) -> bool:
    """Whether the address is one of this machine's own. Nothing is sent: a datagram socket only chooses its route."""
    address = _literal(address) or address
    with socket.socket(socket.AF_INET6 if ":" in address else socket.AF_INET, socket.SOCK_DGRAM) as probe:
        try:
            probe.connect((address, 80))
            return probe.getsockname()[0] == address
        except OSError:
            return False


def _all_foreign(addresses: list[str]) -> bool:
    """On the public internet, and none of the servers we run on: no ``listed`` lifts that."""
    try:
        return bool(addresses) and all(is_public_address(address) and not is_own_address(address) for address in addresses)
    except ValueError:
        return False


async def _addresses(host: str, *, listed: bool) -> list[str]:
    """Every address of the name, or none when one of them is not for us."""
    try:
        found = [host] if _literal(host) else await _in_thread(_lookup, host, pool=_LOOKUPS)
    except (OSError, UnicodeError):
        return []
    return found if _all_foreign(found) and (listed or not any(map(_this_machine, found))) else []


async def _behind_proxy(host: str) -> bool:
    """The proxy looks the name up and refuses inner addresses; what we can see ourselves we refuse before."""
    if _literal(host):
        return _all_foreign([host])
    try:
        async with asyncio.timeout(LOOKUP_BEHIND_PROXY_SECONDS):
            return _all_foreign(await _in_thread(_lookup, host, pool=_LOOKUPS))
    except (OSError, UnicodeError):  # a closed network resolves no outer name; TimeoutError is an OSError
        return True


# ── the shared cache ──


async def _cache(method: str, *args: Any) -> Any:
    from django.core.cache import cache

    return await _in_thread(own_connections(lambda: getattr(cache, method)(*args)))


def _key(what: str, of: str) -> str:
    return f"django_cfg:web:{what}:{hashlib.sha256(of.encode()).hexdigest()[:32]}"


async def _turn(host: str) -> None:
    """Waits for this host's turn: one request a second, for all people and workers together."""
    while not await _cache("add", _key("pace", host), 1, PACE_SECONDS):
        await asyncio.sleep(0.1)


# ── the request ──


class _Unreadable(Exception):
    """Carries the ``why`` of ``not_readable``."""


@functools.cache
def _tls() -> ssl.SSLContext:
    return httpx.create_ssl_context()


def _request(url: httpx.URL, address: str | None) -> httpx.Request:
    headers = {
        "Host": url.netloc.decode("ascii"),
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/xhtml+xml,text/plain;q=0.9,application/json;q=0.8",
        "Accept-Encoding": "gzip",
        "Connection": "close",
    }
    wait = httpx.Timeout(CALL_SECONDS, connect=CONNECT_SECONDS).as_dict()
    # The certificate is checked against the name, whatever address is dialled.
    extensions = {"timeout": wait, "sni_hostname": url.raw_host.decode("ascii")}
    return httpx.Request("GET", url if address is None else url.copy_with(host=address), headers=headers, extensions=extensions)


class _Meter:
    """How much a server may still send, framing included. Chunks of one byte and endless "103 Early Hints" cost our event loop
    far more than their size: read in small pieces, they let others in between; and they end long before the time is up."""

    def __init__(self) -> None:
        self.left = MAX_HEAD


class _Wire(httpcore.AsyncNetworkStream):
    def __init__(self, stream: httpcore.AsyncNetworkStream, meter: _Meter) -> None:
        self._stream, self._meter = stream, meter

    async def read(self, max_bytes: int, timeout: float | None = None) -> bytes:
        data = await self._stream.read(min(max_bytes, READ_BYTES), timeout)
        self._meter.left -= len(data)
        if self._meter.left < 0:
            raise _Unreadable("size")
        return data

    async def write(self, buffer: bytes, timeout: float | None = None) -> None:
        await self._stream.write(buffer, timeout)

    async def aclose(self) -> None:
        await self._stream.aclose()

    async def start_tls(self, ssl_context: ssl.SSLContext, server_hostname: str | None = None, timeout: float | None = None) -> httpcore.AsyncNetworkStream:
        return _Wire(await self._stream.start_tls(ssl_context, server_hostname, timeout), self._meter)

    def get_extra_info(self, info: str) -> Any:
        return self._stream.get_extra_info(info)


class _Network(httpcore.AsyncNetworkBackend):
    def __init__(self, backend: httpcore.AsyncNetworkBackend, meter: _Meter) -> None:
        self._backend, self._meter = backend, meter

    async def connect_tcp(self, *args: Any, **kwargs: Any) -> httpcore.AsyncNetworkStream:
        return _Wire(await self._backend.connect_tcp(*args, **kwargs), self._meter)

    async def sleep(self, seconds: float) -> None:
        await self._backend.sleep(seconds)


def _transport(url: httpx.URL, meter: _Meter) -> httpx.AsyncBaseTransport:
    transport = httpx.AsyncHTTPTransport(verify=_tls(), trust_env=False, **egress.transport_kwargs(str(url)))
    pool = transport._pool  # httpx has no word for this; a test fails when it moves
    pool._network_backend = _Network(pool._network_backend, meter)
    return transport


async def _get(url: httpx.URL, *, listed: bool, for_robots: bool) -> Outcome | httpx.URL:
    """One request: an outcome, or the address it sends on to."""
    host = url.raw_host.decode("ascii")
    proxied = egress.proxy_for(str(url)) is not None
    if proxied and not can_go_out():
        return NOT_ALLOWED
    addresses = ([None] if await _behind_proxy(host) else []) if proxied else await _addresses(host, listed=listed)
    outcome = NOT_ALLOWED
    for address in addresses[:3]:
        try:
            outcome = await _ask(url, address, for_robots=for_robots)
        except httpx.ConnectTimeout:
            outcome = Outcome("too_slow", host=host)
            continue
        except httpx.ConnectError:
            continue
        except httpx.TimeoutException:
            return Outcome("too_slow", host=host)
        except httpx.ProxyError:
            return NOT_ALLOWED
        except _Unreadable as exc:
            return Outcome("not_readable", why=str(exc), host=host)
        except (httpx.HTTPError, OSError):
            return Outcome("not_readable", why="broken", host=host)
        break
    if proxied and url.scheme == "http" and isinstance(outcome, Outcome) and outcome.kind == "refused":
        return NOT_ALLOWED  # may be the proxy's own words about an inner name
    return outcome


async def _ask(url: httpx.URL, address: str | None, *, for_robots: bool) -> Outcome | httpx.URL:
    meter = _Meter()
    async with _transport(url, meter) as transport:
        response = await transport.handle_async_request(_request(url, address))
        meter.left = 2 * (robots.MAX_BYTES if for_robots else MAX_BYTES)
        try:
            return await _answer(url, response, for_robots=for_robots)
        finally:
            await response.aclose()


async def _answer(url: httpx.URL, response: httpx.Response, *, for_robots: bool) -> Outcome | httpx.URL:
    host = url.raw_host.decode("ascii")
    if response.status_code in _REDIRECT and (location := response.headers.get("location")):
        return _onward(url, location)
    if not 200 <= response.status_code < 300:
        return Outcome("refused", status=response.status_code, host=host)
    content_type = response.headers.get("content-type", "")[:200]
    if not for_robots and not readable_type(content_type):
        raise _Unreadable("type")
    body = await _body(response, robots.MAX_BYTES if for_robots else MAX_BYTES, cut=for_robots)
    return Outcome("opened", host=host, address=str(url), content_type=content_type, body=body)


def _onward(url: httpx.URL, location: str) -> httpx.URL:
    if _BAD.search(location) or len(location) > MAX_ADDRESS:
        raise _Unreadable("redirects")
    try:
        return url.join(location)
    except (httpx.InvalidURL, ValueError, TypeError):
        raise _Unreadable("redirects") from None


async def _body(response: httpx.Response, limit: int, *, cut: bool) -> bytes:
    """At most ``limit`` bytes, on the wire and unpacked. Only gzip is asked for and taken: its unpacking can be stopped in the middle."""
    packing = [word for word in response.headers.get("content-encoding", "").lower().replace(" ", "").split(",") if word not in ("", "identity")]
    if packing not in ([], ["gzip"], ["x-gzip"]):
        raise _Unreadable("packing")
    unpack = _Gunzip() if packing else None
    body = bytearray()
    wire = chunks = 0
    async for chunk in response.stream:
        wire += len(chunk)
        chunks += 1
        if chunks > MAX_CHUNKS:
            raise _Unreadable("packing")
        body += unpack.feed(chunk, limit + 1 - len(body)) if unpack else chunk
        if len(body) > limit or wire > limit:
            if cut:
                return bytes(body[:limit])
            raise _Unreadable("size")
    if unpack and wire and not unpack.whole:
        raise _Unreadable("broken")
    return bytes(body)


class _Gunzip:
    MEMBERS = 100  # a file may be several packed ones in a row; each costs a new unpacker

    def __init__(self) -> None:
        self._started = 1
        self._unpacker = zlib.decompressobj(zlib.MAX_WBITS | 16)

    @property
    def whole(self) -> bool:
        return self._unpacker.eof

    def feed(self, data: bytes, room: int) -> bytes:
        out = bytearray()
        try:
            while data and len(out) < room:
                if self._unpacker.eof:
                    data = data.lstrip(b"\0")
                    if not data:
                        break
                    self._started += 1
                    if self._started > self.MEMBERS:
                        raise _Unreadable("packing")
                    self._unpacker = zlib.decompressobj(zlib.MAX_WBITS | 16)
                out += self._unpacker.decompress(data, room - len(out))
                data = self._unpacker.unconsumed_tail or self._unpacker.unused_data
        except zlib.error:
            raise _Unreadable("broken") from None
        return bytes(out)


# ── robots.txt ──


async def _robots_refuse(url: httpx.URL, listed: frozenset[str], within: frozenset[str] | None) -> Outcome | None:
    """None when the site lets an automatic reader follow this link.

    After RFC 9309: no file (any 4xx) means all may be read; a file that cannot be had (5xx, no answer, broken) means nothing may, for now.
    """
    origin = url.copy_with(raw_path=b"/robots.txt")
    key = _key("robots", str(origin))
    known = await _cache("get", key)
    if known is None:
        answer = await _hops(origin, listed, within, obey_robots=False, for_robots=True)
        if answer.kind in ("not_allowed", "too_slow"):  # so would the page be
            return answer
        known = _robots_known(answer)
        long = known["open"] and len(known["rules"]) <= 2_000  # a stranger's file of half a megabyte does not stay in the cache for a day
        await _cache("set", key, known, ROBOTS_KEPT if long else ROBOTS_KEPT_SHORT)
    if known["open"] and robots.may_read([tuple(rule) for rule in known["rules"]], url.raw_path.decode("ascii")):
        return None
    return Outcome("refused", why="robots", host=url.raw_host.decode("ascii"))


def _robots_known(answer: Outcome) -> dict:
    if answer.kind == "opened":
        return {"open": True, "rules": robots.rules_for(answer.body.decode("utf-8", "replace").removeprefix("\ufeff"), AGENT)}
    missing = answer.kind == "refused" and 400 <= (answer.status or 0) < 500
    # More redirects than the standard asks us to follow: "MAY assume that the robots.txt file is unavailable".
    return {"open": missing or answer.why == "redirects", "rules": []}


# ── the whole call ──


def _site(url: httpx.URL) -> str:
    return url.raw_host.decode("ascii", "replace").lower().removeprefix("www.")


async def _hops(url: httpx.URL, listed: frozenset[str], within: frozenset[str] | None, *, obey_robots: bool, for_robots: bool = False) -> Outcome:
    typed = "" if obey_robots or for_robots else _site(url)
    for _ in range((ROBOTS_REDIRECTS if for_robots else MAX_REDIRECTS) + 1):
        checked = _target(str(url), typed=_site(url) == typed)  # a redirect to another site is not what the person wrote
        host = checked.raw_host.decode("ascii") if checked is not None else ""
        if checked is None or (within is not None and host not in within) or (host not in listed and _own(host)):
            return NOT_ALLOWED
        if obey_robots and (refusal := await _robots_refuse(checked, listed, within)):
            return refusal
        await _turn(host)
        answer = await _get(checked, listed=host in listed, for_robots=for_robots)
        if isinstance(answer, Outcome):
            return answer
        url = answer
    return Outcome("not_readable", why="redirects", host=host)


def _names(hosts: Iterable[str]) -> frozenset[str]:
    return frozenset(name.lower().removesuffix(".") for name in hosts)


async def fetch(address: str, *, listed_hosts: Iterable[str] = (), within: Iterable[str] | None = None, followed: bool) -> Outcome:
    """GET ``address`` within ten seconds, all told. Never raises for what the address or the server does.

    ``followed``: a link that a model chose, so robots.txt counts; an address that the person wrote is asked for as a browser would.
    ``listed_hosts``: exact names the project vouches for. It lifts the ban on the project's own hosts and nothing else: they too must be public, and not on a server of ours.
    ``within``: exact names that no request may leave, redirects and robots.txt included; any other host is not even looked up. None: any public host.
    """
    url = _target(address, typed=not followed)
    if url is None:
        return NOT_ALLOWED
    if own_addresses_missing():
        logger.warning("web reader: closed: %s", why_closed())
        return NOT_ALLOWED
    _silence_transport()
    quiet = _QUIET.set(True)
    host = url.raw_host.decode("ascii")
    listed = _names(listed_hosts)
    try:
        async with asyncio.timeout(CALL_SECONDS):
            outcome = await _hops(url, listed, None if within is None else _names(within), obey_robots=followed)
    except TimeoutError:
        outcome = Outcome("too_slow", host=host)
    except Exception as exc:  # noqa: BLE001 - the shared cache is away, or a mistake of ours: closed, and without the address
        logger.warning("web reader: %s not opened: %s", host, type(exc).__name__)
        return NOT_ALLOWED
    finally:
        _QUIET.reset(quiet)
    logger.info("web reader: %s %s", host, outcome.kind)
    return outcome


__all__ = ["Outcome", "can_go_out", "fetch", "why_closed"]
