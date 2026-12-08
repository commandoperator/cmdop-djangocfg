"""Is the MCP consent page really there? A live check of the URL ``oauth/authorize`` redirects people to.

Since 2.4.186 the default consent page is a host frontend route (``<site_url>/connect/mcp/authorize``, where the host
mounts ``McpConsentPage``). The backend cannot see the frontend build, so a backend deployed without that route breaks
MCP sign-in for every assistant. ``manage.py cfg mcp-consent check`` requests each consent URL the deployment would
redirect to (per OAuth profile: its ``consent_url``, else the site ``site_for`` gives the authorize host) and fails on
anything but a page:

- pass: 2xx, after at most 3 same-origin redirects (a sign-in redirect is fine: the route exists);
- fail: 404/410, 5xx, an off-origin redirect, or no answer;
- inconclusive (a warning, not a failure): a sibling path that cannot exist answers 2xx too, so the frontend serves
  every path (an SPA catch-all) and a 2xx proves nothing; check the route in the frontend build instead.

Read-only GETs, no fragment (the signed request never leaves the browser), no cookies.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Callable, Iterable, Optional
from urllib.error import HTTPError
from urllib.parse import urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

MISSING_SIBLING = "__cfg_consent_probe_missing__"


@dataclass(frozen=True)
class ConsentFinding:
    level: str  # "pass" | "warn" | "fail"
    profile: str
    url: str
    message: str

    def __str__(self):
        return f"{self.level.upper()} {self.profile} {self.url} {self.message}"


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def http_get(url: str, timeout: float = 7.0):
    """(status or error class name, Location header or None) without following redirects."""
    try:
        with build_opener(_NoRedirect()).open(Request(url, headers={"User-Agent": "django-cfg-consent-check"}),
                                              timeout=timeout) as response:
            return response.status, None
    except HTTPError as exc:
        location = exc.headers.get("Location") if exc.headers else None
        exc.close()
        return exc.code, location
    except Exception as exc:  # noqa: BLE001 - DNS, refused, TLS, timeout
        return type(exc).__name__, None


def _authorize_hosts(config, oauth) -> list[str]:
    """Hosts that serve ``oauth/authorize``: the configured issuer's, else every site's ``api_url`` host."""
    from django_cfg.core.site import resolve_sites

    if getattr(oauth, "issuer", None):
        return [urlsplit(oauth.issuer).netloc]
    hosts: list[str] = []
    for url in [getattr(config, "api_url", None), *(site.api_url for site in resolve_sites(config))]:
        host = urlsplit(url or "").netloc
        if host and host not in hosts:
            hosts.append(host)
    return hosts


def consent_urls(config) -> list[tuple[str, str]]:
    """``(profile name, consent page URL)`` for every OAuth profile, exactly as ``oauth/authorize`` picks it.

    A profile's ``consent_url`` wins. Without one, the page is ``/connect/mcp/authorize`` on the site that
    ``site_for`` gives a request to the authorize host (the issuer's host, else each site's ``api_url`` host): only
    the sites that really receive the redirect, not every portal of a multi-site deployment.
    """
    from types import SimpleNamespace

    from django_cfg.core.site import site_for

    from .oauth import DEFAULT_CONSENT_PATH

    mcp = getattr(config, "mcp", None) if config is not None else None
    profiles = getattr(mcp, "profiles", None) or {}
    out: list[tuple[str, str]] = []
    for name, profile in profiles.items():
        oauth = getattr(profile, "oauth", None)
        if not oauth:
            continue
        if oauth.consent_url:
            urls = [oauth.consent_url.split("#", 1)[0]]
        else:
            urls = [site_for(SimpleNamespace(META={"HTTP_HOST": host})).url(DEFAULT_CONSENT_PATH)
                    for host in _authorize_hosts(config, oauth)]
        for url in urls:
            if (name, url) not in out:
                out.append((name, url))
    return out


def _resolve(url: str, fetch: Callable, timeout: float):
    """Final status after at most 3 same-origin redirects; an off-origin redirect is returned as ``"offsite"``."""
    origin = urlsplit(url)[:2]
    for _ in range(4):
        status, location = fetch(url, timeout)
        if not (isinstance(status, int) and 300 <= status < 400 and location):
            return status
        nxt = urljoin(url, location)
        if urlsplit(nxt)[:2] != origin:
            return "offsite"
        url = nxt
    return "redirect-loop"


def sibling(url: str) -> str:
    parts = urlsplit(url)
    base = parts.path.rstrip("/").rsplit("/", 1)[0]
    return f"{parts.scheme}://{parts.netloc}{base}/{MISSING_SIBLING}"


def check(pairs: Iterable[tuple[str, str]], fetch: Callable = http_get, timeout: float = 7.0) -> list[ConsentFinding]:
    findings = []
    for profile, url in pairs:
        status = _resolve(url, fetch, timeout)
        if not (isinstance(status, int) and 200 <= status < 300):
            findings.append(ConsentFinding("fail", profile, url, f"consent page answered {status}: mount "
                                           "McpConsentPage on this route or set MCPOAuthConfig.consent_url"))
            continue
        decoy = _resolve(sibling(url), fetch, timeout)
        if isinstance(decoy, int) and 200 <= decoy < 300:
            findings.append(ConsentFinding("warn", profile, url, "inconclusive: the frontend answers 2xx for a path "
                                           "that cannot exist; check the route in the frontend build"))
        else:
            findings.append(ConsentFinding("pass", profile, url, f"consent page answered {status}"))
    return findings


def run(config, extra_urls: Optional[Iterable[str]] = None, fetch: Callable = http_get, timeout: float = 7.0):
    pairs = consent_urls(config) + [("--url", u) for u in (extra_urls or ())]
    return check(pairs, fetch, timeout)
