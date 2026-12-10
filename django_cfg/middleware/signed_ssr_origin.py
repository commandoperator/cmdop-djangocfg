"""Authenticated server-to-server SSR identity, never X-Forwarded-Host trust.

Only a GET/HEAD request on an explicitly configured internal Django Host with
a current HMAC over the exact path and registered public site can bind Host.
The caller's browser/Origin/Referer headers are not input authority. Default
requests, when the bridge is unused, retain their existing middleware behavior.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import ipaddress
import re
import time
from urllib.parse import urlsplit

from django.conf import settings
from django.http import HttpResponse
from django_cfg.core.site import resolve_sites
from django_cfg.core.state.registry import get_current_config

_HEADER = "HTTP_X_DJANGO_CFG_SSR"
_SIGNED = re.compile(r"^v1\.([1-9][0-9]{0,10})\.([A-Za-z0-9_-]{12,400})\.([0-9a-f]{64})$")
_MAX_LENGTH = 512


def _reject() -> HttpResponse:
    response = HttpResponse("Forbidden", status=403, content_type="text/plain")
    response["Cache-Control"] = "private, no-store"
    return response


def _valid_path(path: str) -> bool:
    return (
        path.startswith("/") and "//" not in path and "\\" not in path and
        "%" not in path and all(p not in (".", "..") for p in path.split("/"))
        and all(32 <= ord(ch) <= 126 for ch in path)
    )


class SignedSSROriginMiddleware:
    """Opt-in Site and URL attribution for a trusted internal SSR read only."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        config = get_current_config()
        bridge = getattr(config, "ssr_bridge", None)
        raw = request.META.get(_HEADER)
        if raw is None:
            # A normal browser/API request cannot inherit a renderer identity.
            return self.get_response(request)
        if raw == "":
            return _reject()
        if not bridge or not bridge.enabled or not isinstance(raw, str) or len(raw) > _MAX_LENGTH:
            return _reject()
        if (request.method not in ("GET", "HEAD")
                or getattr(settings, "USE_X_FORWARDED_HOST", False)
                or request.META.get("HTTP_HOST") not in bridge.internal_hosts
                or any(key in request.META for key in
                       ("HTTP_X_FORWARDED_HOST", "HTTP_ORIGIN", "HTTP_REFERER"))):
            return _reject()
        path = request.path_info
        if not _valid_path(path) or not any(path.startswith(p) for p in bridge.path_prefixes):
            return _reject()

        match = _SIGNED.fullmatch(raw)
        if not match:
            return _reject()
        stamp, encoded, signature = match.groups()
        now = int(time.time())
        timestamp = int(stamp)
        if abs(now - timestamp) > bridge.max_age_seconds:
            return _reject()
        try:
            payload = base64.b64decode(encoded + "=" * (-len(encoded) % 4),
                                       altchars=b"-_", validate=True)
            origin = payload.decode("ascii")
        except (UnicodeError, ValueError):
            return _reject()
        # Require one canonical spelling, or different URL parsers could
        # interpret the *same signed bytes* as different Host identities.
        try:
            parsed = urlsplit(origin)
            _ = parsed.port  # Force malformed IPv6/ports to fail closed.
        except ValueError:
            return _reject()
        if (parsed.scheme != "https" or not parsed.hostname
                or parsed.username or parsed.password
                or parsed.path or parsed.query or parsed.fragment
                or origin != "https://" + parsed.netloc
                or parsed.netloc != parsed.netloc.lower()
                or base64.urlsafe_b64encode(payload).rstrip(b"=").decode() != encoded):
            return _reject()
        # An internal/local origin is never a public brand, even when a
        # deployment accidentally registers it among test site origins.
        host = parsed.hostname
        if (host in ("localhost", "0.0.0.0") or "." not in host
                or host.endswith((".localhost", ".local", ".internal", ".svc", ".cluster.local"))):
            return _reject()
        try:
            ipaddress.ip_address(host)
        except ValueError:
            pass
        else:
            return _reject()

        allowed = []
        for site in resolve_sites(config):
            public = {site.site_url}
            for declared in getattr(config, "sites", []):
                if declared.key == site.key:
                    public.update(declared.extra_origins)
            if origin in public:
                allowed.append(site)
        if len(allowed) != 1:
            return _reject()

        message = ("v1\n" + stamp + "\n" + request.method + "\n"
                   + request.get_full_path() + "\n" + origin).encode("utf-8")
        secret = bridge.secret.get_secret_value().encode("utf-8")
        expected = hmac.new(secret, message, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, signature):
            return _reject()

        # The signature is verified BEFORE touching public request identity.
        # Django's SecurityMiddleware and SiteMiddleware run AFTER this.
        # No client IP, authentication, throttling, session or CORS policy is
        # changed. A consumer can explicitly recognize this read-only flag.
        request.META["HTTP_HOST"] = parsed.netloc
        request.META["HTTP_X_FORWARDED_PROTO"] = "https"
        request.META["wsgi.url_scheme"] = "https"
        request._django_cfg_site = allowed[0]
        request.django_cfg_trusted_ssr = True
        return self.get_response(request)
