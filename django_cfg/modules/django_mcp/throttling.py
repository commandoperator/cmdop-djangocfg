"""Rate limiting for the MCP endpoints.

**`rate_limit` was declared and never enforced.** The field was validated
(`__cfg__.py`), stored, and passed into the built config — and nothing read it.
Searching the module for a throttle returned the config plumbing and nothing
else. A field that looks like a limit and is not one answers the reviewer's
question wrongly, which is worse than having no field.

Behind an access key that was tolerable: the caller is known and the key can be
rotated. It is not tolerable for an anonymous endpoint, which runs database
queries for whoever asks at whatever rate they ask.

Three properties this module must keep:

**Anonymous callers are bucketed by IP, a signed-in person by account, key holders by key.**
One bucket for everyone would let a single anonymous caller exhaust the limit
for every other client, turning a rate limit into a denial-of-service lever.

**Refused credentials are counted by address.** Each unknown key begins a count of its own, so a caller with a new one
each time never met the limit. After ``REFUSED_MAX`` refusals in a minute an address gets 429 for keys that nobody has
seen work. A key that worked in the last hour goes on, also behind the same address, and so does a signed-in person.

**A missing cache backend must not silently disable the limit.** Django's
default is LocMemCache — per process, so a multi-worker deployment enforces the
rate N times over. That is a real weakening and it is logged once at startup
rather than discovered from a bill.
"""

from __future__ import annotations

import hashlib
import ipaddress
import logging

from django.core.cache import cache
from rest_framework.throttling import SimpleRateThrottle

logger = logging.getLogger(__name__)

#: Used when the config cannot be read at all. Deliberately tight: an endpoint
#: whose policy is unknown should not be the fast path.
FALLBACK_RATE = "60/minute"

#: So many refused credentials from one address in ``REFUSED_WINDOW_S`` are a mistyped key and its retries, not more.
REFUSED_MAX = 30
REFUSED_WINDOW_S = 60
WORKED_S = 3600  # counted from its last use


def _hashed(credential: str) -> str:
    # Cache keys reach logs, memcached dumps and error reporters, and the raw value is the credential itself.
    return hashlib.sha256(credential.encode("utf-8")).hexdigest()[:32]


def _refused_key(request) -> str | None:
    """The count of the visitor's address, or None when the address is not a visitor's.

    Behind a proxy that ``edge`` does not name, every request has the proxy's address: one stranger would then shut the
    door for all. So a private address and Cloudflare's own count for nobody. An IPv6 visitor owns a whole /64.
    """
    from django_cfg.core.edge import cloudflare_networks, get_client_ip, parse_ip

    address = parse_ip(get_client_ip(request))
    if address is None or any(address in network for network in (*_INNER, *cloudflare_networks()) if network.version == address.version):
        return None
    if address.version == 6:
        address = ipaddress.ip_network((address, 64), strict=False).network_address
    return f"mcp:refused:{address}"


_INNER = tuple(map(ipaddress.ip_network, (
    "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "::1/128", "fc00::/7", "fe80::/10",
)))


def note_outcome(request, accepted: bool) -> None:
    """Called by the views once the credential was checked. A cache that fails costs the count, not the request."""
    from .auth import presented_credential

    presented = presented_credential(request)
    if not presented:
        return  # nothing was guessed; the limit by address counts it already
    try:
        if accepted:
            cache.set("mcp:worked:" + _hashed(presented), 1, WORKED_S)
            return
        key = _refused_key(request)
        if key is None:
            return
        cache.add(key, 0, REFUSED_WINDOW_S)
        cache.incr(key)
    except ValueError:  # expired between the two
        pass
    except Exception as exc:  # noqa: BLE001 — never break a request on the cache
        logger.warning("MCP throttle could not count a credential (%s)", type(exc).__name__)


class MCPRateThrottle(SimpleRateThrottle):
    """Throttle whose rate comes from the MCP config, not DRF settings.

    DRF resolves a rate from ``THROTTLE_RATES[scope]``, which lives in Django
    settings. The MCP limit lives in the project's MCP config, so the rate is
    read here instead. DRF instantiates a throttle per request, so this reads
    live — a rate change does not need a restart.
    """

    scope = "mcp"

    def __init__(self):
        self.rate = self.get_rate()
        self.num_requests, self.duration = self.parse_rate(self.rate)

    def get_rate(self) -> str:
        try:
            from django_cfg.core.state import get_current_config

            config = get_current_config()
            mcp_config = config.mcp if config and config.mcp else None
            if mcp_config is None:
                # MCP unconfigured: the endpoint is not serving anything, and a
                # throttle that raised here would break the 404 path.
                return FALLBACK_RATE
            return str(getattr(mcp_config, "rate_limit", None) or FALLBACK_RATE)
        except Exception as exc:  # noqa: BLE001 — never break a request on config
            logger.warning("MCP throttle could not read its rate (%s); using %s", exc, FALLBACK_RATE)
            return FALLBACK_RATE

    def allow_request(self, request, view):
        """A profile's own ``rate_limit`` counts for the requests that profile answers."""
        if self._too_many_refused(request):
            self.refused = True
            return False
        rate = None
        try:
            find = getattr(view, "_get_profile", None)
            rate = getattr(find(), "rate_limit", None) if find is not None else None
        except Exception as exc:  # noqa: BLE001 — never break a request on config
            logger.warning("MCP throttle could not read the profile's rate (%s); using %s", exc, self.rate)
        if rate:
            self.rate = str(rate)
            self.num_requests, self.duration = self.parse_rate(self.rate)
        return super().allow_request(request, view)

    #: Set when the address, not the credential's own rate, is why the request is refused.
    refused = False

    def wait(self):
        return REFUSED_WINDOW_S if self.refused else super().wait()

    def _too_many_refused(self, request) -> bool:
        from .auth import presented_credential

        presented = presented_credential(request)
        if not presented:
            return False
        try:
            key = _refused_key(request)
            if key is None or int(cache.get(key) or 0) < REFUSED_MAX:
                return False
            return not (self._person(presented) or cache.get("mcp:worked:" + _hashed(presented)))
        except Exception as exc:  # noqa: BLE001 — never break a request on the cache
            logger.warning("MCP throttle could not read the refused count (%s)", type(exc).__name__)
            return False

    def get_cache_key(self, request, view) -> str | None:
        """One bucket per credential, or per IP when anonymous.

        Sharing one bucket across callers would let any single client exhaust
        the limit for all of them.
        """
        from .auth import presented_credential

        presented = presented_credential(request)
        if person := self._person(presented):
            # Not the token: it changes every hour, and with it the count would begin anew.
            ident = "user:" + person
        elif presented:
            ident = "key:" + _hashed(presented)
        else:
            ident = "ip:" + (self.get_ident(request) or "unknown")

        return self.cache_format % {"scope": self.scope, "ident": ident}

    @staticmethod
    def _person(presented: str | None) -> str | None:
        """Whose OAuth token this is, by its signature alone: whether it still opens anything is decided after the limit."""
        from .oauth import unseal

        payload = unseal(presented, "access") if presented else None
        return str(payload["uid"]) if payload and payload.get("uid") is not None else None
