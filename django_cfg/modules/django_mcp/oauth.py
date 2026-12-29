"""OAuth 2.1 for an MCP profile: sign in instead of pasting a key.

Claude (web, Desktop), ChatGPT, Claude Code, Codex, Cursor and VS Code all
connect to a remote MCP server by URL and authenticate with OAuth; none of the
web ones can send a custom header. This is the smallest server they accept:

- discovery: RFC 9728 protected-resource and RFC 8414 server metadata;
- RFC 7591 dynamic registration, public clients, PKCE S256 only;
- optional Client ID Metadata Documents (``cimd.py``, opt-in per profile);
- signed credentials bound to current account generations (one cache entry per spent code): the client id, the consent request, the code and both tokens are
  signed (``signing_key`` of the MCP config, else ``SECRET_KEY``; ``django.core.signing``), and no token is stored;
- one row per connection (``connections.py``): the tokens carry its id, so a person can end one program and keep the others.

THE USER IS IDENTIFIED BY THE PROJECT'S FRONTEND, not here. ``authorize``
validates the request and redirects to ``MCPOAuthConfig.consent_url`` with a
signed ``request``. That page signs the visitor in its usual way (django-cfg
``useAuth``), shows who is connecting, and POSTs the request to
``oauth/approve/`` with the user's own API credentials. The code it gets back
is bound to that user; the access token acts as them.

Redirects are limited to the clients' own callbacks (claude.ai, chatgpt.com,
OpenAI platform, Cursor, vscode.dev, Notion, Perplexity) and loopback (Claude Code, Codex, VS
Code), so a stolen client id cannot send a code anywhere else.
"""

from __future__ import annotations

import base64
import calendar
import hashlib
import logging
import re
import time
from typing import Any, Optional
from urllib.parse import urlencode, urlparse

from django.core import signing
from django.http import HttpResponseRedirect, JsonResponse
from django.utils.decorators import method_decorator
from django.views import View
from django.views.decorators.csrf import csrf_exempt
from pydantic import SecretStr
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from django_cfg.mixins import OWN_SIGN_IN
from django_cfg.core.edge import get_client_ip

from . import connections

logger = logging.getLogger(__name__)

SALT = "django_cfg.mcp.oauth"
REQUEST_TTL = 600
CODE_TTL = 120
MAX_REDIRECTS = 5
#: Registrations from one address. A program on a computer registers once; a web assistant registers for many people from few addresses.
REGISTER_PER_10_MIN = 60


# ── signing ──────────────────────────────────────────────────────────────────


def _own_key() -> Optional[str]:
    from django_cfg.core.state import get_current_config

    key = getattr(getattr(get_current_config(), "mcp", None), "signing_key", None)
    return key.get_secret_value() if isinstance(key, SecretStr) else None


def seal(payload: dict, compress: bool = True) -> str:
    return signing.dumps(payload, key=_own_key(), salt=SALT, compress=compress)


def unseal(token: Optional[str], typ: str) -> Optional[dict]:
    """The payload when the signature, the type and the expiry hold."""
    if not token:
        return None
    try:
        key = _own_key()
        # With a key of its own nothing signed by SECRET_KEY opens, nor by an old one: Django would try SECRET_KEY_FALLBACKS by itself.
        payload = signing.loads(token, key=key, salt=SALT, fallback_keys=None if key is None else [])
    except signing.BadSignature:
        return None
    if not isinstance(payload, dict) or payload.get("typ") != typ:
        return None
    exp = payload.get("exp")
    if isinstance(exp, (int, float)) and exp < time.time():
        return None
    return payload


def destination(uri: str) -> str:
    """Where a redirect URI sends the browser, for the consent page: ``host[:port]``, or ``scheme://host`` for a custom scheme."""
    url = urlparse(uri)
    if url.scheme in ("http", "https"):
        return url.netloc.lower()
    return f"{url.scheme}://{url.netloc}".lower()


def _spend_code(code: str) -> bool:
    """True once per code. ``cache.add`` is atomic; a cache that cannot be written refuses (fails safe)."""
    from django.core.cache import cache

    key = "django_cfg.mcp.oauth.code." + hashlib.sha256(code.encode()).hexdigest()
    try:
        return bool(cache.add(key, 1, CODE_TTL + 5))
    except Exception:
        logger.exception("MCP OAuth: code replay guard unavailable; refusing the exchange")
        return False


def _spend_refresh(token: str, payload: dict) -> bool:
    """Strict opt-in public clients rotate refresh tokens once, atomically.

    The replay marker lasts through the original token's expiry, not a new
    unbounded lifetime. A broken cache fails closed rather than letting the
    same refresh token be exchanged simultaneously in multiple workers.
    Legacy profiles keep their existing refresh behavior until their
    consumer migration and revocation policy has been approved.
    """
    from django.core.cache import cache

    key = "django_cfg.mcp.oauth.refresh." + hashlib.sha256(token.encode()).hexdigest()
    exp = payload.get("exp")
    if not isinstance(exp, (float, int)) or isinstance(exp, bool):
        return False
    remaining = int(exp - time.time())
    if remaining <= 0:
        return False
    try:
        return bool(cache.add(key, 1, remaining + 5))
    except Exception:
        logger.exception("MCP OAuth: refresh replay guard unavailable; refusing token rotation")
        return False


def challenge_for(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode("ascii", "ignore")).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")


# ── clients ──────────────────────────────────────────────────────────────────

_LOOPBACK = {"localhost", "127.0.0.1", "[::1]", "::1"}

_EXACT_CALLBACKS = frozenset(
    {
        ("app.notion.com", "/workflows/mcp/oauth/callback"),
        ("www.perplexity.ai", "/rest/connections/oauth_callback"),
        ("enterprise.perplexity.ai", "/rest/connections/oauth_callback"),
    }
)


def allowed_redirect(uri: str) -> bool:
    """Only the known clients' callbacks, or the user's own machine."""
    try:
        url = urlparse(uri)
    except ValueError:
        return False
    if url.username or url.password or url.fragment:
        return False
    host = (url.hostname or "").lower()
    if url.scheme == "https":
        if host in ("claude.ai", "claude.com"):
            return url.path == "/api/mcp/auth_callback"
        if host == "chatgpt.com":
            return url.path == "/connector_platform_oauth_redirect" or bool(
                re.fullmatch(r"/connector/oauth/[\w-]+", url.path)
            )
        if host == "platform.openai.com":
            return url.path == "/apps-manage/oauth"
        if host in ("vscode.dev", "insiders.vscode.dev"):
            return url.path == "/redirect"
        # Exact host and path, no wildcard: Notion's custom MCP connection
        # (its Advanced settings print this URL) and Perplexity's custom
        # remote connector (standard and Enterprise subdomain).
        return (host, url.path) in _EXACT_CALLBACKS
    if url.scheme == "http":
        return host in _LOOPBACK
    if url.scheme == "cursor":
        return url.netloc == "anysphere.cursor-mcp"
    return False


def client_from_id(client_id: Optional[str]) -> Optional[dict]:
    return unseal(client_id, "client")


def _cimd_enabled(profile) -> bool:
    return bool(getattr(getattr(profile, "oauth", None), "client_metadata_documents", False))


def resolve_client(client_id: Optional[str], profile, visitor: str = "") -> Optional[dict]:
    """A registered (signed) client, or, when the profile accepts them, a metadata-document client."""
    client = client_from_id(client_id)
    if client is not None:
        return client
    if _cimd_enabled(profile):
        from . import cimd

        return cimd.client_from_document(client_id, allowed_redirect, visitor=visitor)
    return None


def known_client_id(client_id: Optional[str], profile) -> bool:
    """For refresh: the id still names a client this profile accepts (no fetch)."""
    if client_from_id(client_id) is not None:
        return True
    if _cimd_enabled(profile):
        from . import cimd

        return cimd.is_metadata_url(client_id)
    return False


def redirect_allowed(client: dict, uri: str) -> bool:
    uris = client.get("uris") or []
    if client.get("cimd"):
        from . import cimd

        return bool(uri) and allowed_redirect(uri) and cimd.redirect_matches(uris, uri)
    return uri in uris


# ── tokens ───────────────────────────────────────────────────────────────────


def key_generation(user_pk: Any) -> int:
    """The user's key generation: ``UserAPIKey.reissued_at`` as integer microseconds.

    0 when the key was never regenerated or the user has no key row. Microseconds,
    not seconds: two regenerations in the same second would otherwise share a
    generation and the older tokens would survive the second one. Costs one query.
    """
    from django_cfg.apps.system.accounts.models import UserAPIKey

    at = UserAPIKey.objects.filter(user_id=user_pk).values_list("reissued_at", flat=True).first()
    if at is None:
        return 0
    return calendar.timegm(at.utctimetuple()) * 1_000_000 + at.microsecond


def token_generation(payload: dict) -> int:
    """A token without ``kg`` (issued before regenerating counted) is generation 0."""
    kg = payload.get("kg")
    return kg if isinstance(kg, int) and not isinstance(kg, bool) and kg > 0 else 0


def session_generation(user) -> int:
    """Independent session cutoff, in exact integer UTC microseconds."""
    at = getattr(user, "tokens_valid_after", None)
    if at is None:
        return 0
    return calendar.timegm(at.utctimetuple()) * 1_000_000 + at.microsecond


def _session_claim(payload: dict) -> int:
    # Tokens minted before this feature are generation zero.
    value = payload.get("sg", 0)
    return value if type(value) is int and value >= 0 else -1


def issue_tokens(profile, user_pk: Any, client_id: str, *, generation: Optional[tuple[int, int]] = None, connection: Any = None) -> dict:
    """Keep the validated generation when exchanging an existing credential.

    A concurrent logout/rotation must never upgrade a stale exchange into the
    new generation. Callers starting a new trusted session omit generation.
    """
    now = time.time()
    if generation is None:
        user = _active_user(user_pk)
        if user is None:
            raise ValueError("Inactive account")
        generation = (key_generation(user_pk), session_generation(user))
    kg, sg = generation
    resource = getattr(profile.oauth, "resource_uri", None)
    common = {"uid": user_pk, "kg": kg, "sg": sg, "prof": profile.name}
    if resource:
        common["res"] = resource
    if connection is not None:
        common["gid"] = str(connection.pk)
    ends = connections.lifetime(profile.oauth.access_ttl, connection)
    access = seal({**common, "typ": "access", "exp": ends})
    refresh = seal({**common, "typ": "refresh", "cid": client_id, "exp": connections.lifetime(profile.oauth.refresh_ttl, connection)})
    return {
        "access_token": access,
        "token_type": "Bearer",
        "expires_in": max(1, round(ends - now)),
        "refresh_token": refresh,
    }


def issue_setup_access(profile, user_pk: Any, connection: Any = None) -> tuple[str, int]:
    """The access token a setup code is exchanged for: the profile's own access token, current generations, living
    ``oauth.setup_ttl`` (no refresh). Revoked like every token here: sign out everywhere, regenerate the key."""
    user = _active_user(user_pk)
    if user is None:
        raise ValueError("Inactive account")
    ends = connections.lifetime(int(profile.oauth.setup_ttl), connection)
    payload = {
        "uid": user_pk, "kg": key_generation(user_pk), "sg": session_generation(user), "prof": profile.name,
        "typ": "access", "exp": ends, "via": "setup",
        **({"gid": str(connection.pk)} if connection is not None else {}),
    }
    resource = getattr(profile.oauth, "resource_uri", None)
    if resource:
        payload["res"] = resource
    return seal(payload), max(1, round(ends - time.time()))


def user_for_access_token(token: str, profile) -> Any:
    """The active user an access token acts as, or ``None``."""
    payload = unseal(token, "access")
    if not payload or payload.get("prof") != getattr(profile, "name", None):
        return None
    resource = getattr(getattr(profile, "oauth", None), "resource_uri", None)
    # An old signed token with only 'prof' is not an audience-bound token.
    # Legacy profiles retain their existing behavior; strict profiles never
    # upgrade that old credential or accept one minted for another resource.
    if resource and payload.get("res") != resource:
        return None
    user = _active_user(payload.get("uid"), payload)
    if user is None:
        return None
    if "gid" in payload:
        row = connections.find(payload["gid"], profile, user.pk)
        if row is None:
            return None
        connections.used(row)
        user.mcp_grant = connections.as_grant(row)
    elif getattr(getattr(profile, "oauth", None), "grant_terms", None):
        return None  # from before the project judged connections: it has no value, so the person connects again
    return user


def _active_user(pk: Any, token: Optional[dict] = None) -> Any:
    """The active user; with a ``token`` payload, only if its key and session generations are still current."""
    from django.contrib.auth import get_user_model

    if pk is None:
        return None
    # Without the password hash: nothing here needs it, and the role of an MCP process need not be able to read it.
    user = get_user_model().objects.defer("password").filter(pk=pk, is_active=True).first()
    if user is not None and getattr(user, "is_deleted", False):
        return None
    if user is not None and token is not None:
        if _session_claim(token) != session_generation(user) or token_generation(token) != key_generation(user.pk):
            return None
    return user


# ── where things live ────────────────────────────────────────────────────────


class IssuerNotAllowed(Exception):
    """The request arrived on a host that is not an issuer of this server."""


def canonical_resource(profile) -> Optional[str]:
    """The explicitly approved public resource, or None for legacy profiles."""
    return getattr(getattr(profile, "oauth", None), "resource_uri", None)


def strict_origin_allowed(request, profile) -> bool:
    """Fail closed on the exact Host and TLS of an opt-in site-bound profile.

    X-Forwarded-Host is deliberately *not* read. The actual site ingress must
    preserve and validate HTTP Host; Django must see an HTTPS request after
    the trusted reverse proxy's scheme handling.
    """
    if not canonical_resource(profile):
        return True
    configured = getattr(profile.oauth, "issuer", None)
    try:
        host = request.META.get("HTTP_HOST", "")
        return bool(
            configured and host and host.casefold() == urlparse(configured).netloc.casefold()
            and request.is_secure()
        )
    except (AttributeError, ValueError):
        return False


def issuer(request, profile) -> str:
    """The public origin of this authorization server.

    The configured ``oauth.issuer`` wins. Without one it is the request's own
    origin, but only when its host is the ``api_url`` host of a site: a forged
    ``Host`` must not put its own origin into the discovery documents and into
    the consent request. Anything else raises ``IssuerNotAllowed``. Development
    accepts any host (``localhost`` and ``127.0.0.1`` are one server).
    """
    configured = profile.oauth.issuer
    if canonical_resource(profile) and not strict_origin_allowed(request, profile):
        raise IssuerNotAllowed("Strict MCP site Host or HTTPS scheme does not match the configured issuer")
    if configured:
        return configured.rstrip("/")
    origin = request.build_absolute_uri("/").rstrip("/")
    if not _issuer_allowed(origin):
        raise IssuerNotAllowed(origin)
    return origin


def _issuer_allowed(origin: str) -> bool:
    from django_cfg.core.site import sites
    from django_cfg.core.state import get_current_config

    config = get_current_config()
    if config is not None and config.is_development:
        return True
    host = urlparse(origin).netloc.lower()
    return any(urlparse(site.api_url).netloc.lower() == host for site in sites())


def resource_url(request, profile) -> str:
    origin = issuer(request, profile)
    return canonical_resource(profile) or f"{origin}/{profile.path.strip('/')}/"


def resource_metadata_url(request, profile) -> str:
    origin = issuer(request, profile)
    suffix = f"{origin}/.well-known/oauth-protected-resource/{profile.path.strip('/')}"
    return suffix if canonical_resource(profile) else suffix + "/"


def www_authenticate(request, profile) -> str:
    """The 401 challenge that starts a client's discovery."""
    return f'Bearer resource_metadata="{resource_metadata_url(request, profile)}"'


def _profile(name: Optional[str]):
    from django_cfg.core.state import get_current_config

    config = get_current_config()
    mcp = getattr(config, "mcp", None) if config else None
    profiles = getattr(mcp, "profiles", None) or {}
    if name:
        profile = profiles.get(name)
        return profile if profile is not None and profile.oauth else None
    return next((p for p in profiles.values() if p.oauth), None)


def _root_discovery_profile(request):
    """A bare .well-known URI has no path profile: require one site identity.

    A lone legacy profile keeps its historical root discovery. As soon as a
    strict public site exists, only a UNIQUE strict profile whose configured
    issuer matches the actual HTTPS Host can answer this bare root. A mismatch
    or two profiles on one issuer are ambiguous and fail closed; clients of
    those profiles can use path-suffixed discovery instead.
    """
    from django_cfg.core.state import get_current_config

    config = get_current_config()
    mcp = getattr(config, "mcp", None) if config else None
    oauth_profiles = [
        profile for profile in (getattr(mcp, "profiles", None) or {}).values()
        if getattr(profile, "oauth", None)
    ]
    strict = [profile for profile in oauth_profiles if canonical_resource(profile)]
    if strict:
        matching = [profile for profile in strict if strict_origin_allowed(request, profile)]
        return matching[0] if len(matching) == 1 else None
    return oauth_profiles[0] if oauth_profiles else None


def _json(body: dict, status: int = 200, cache: bool = False) -> JsonResponse:
    response = JsonResponse(body, status=status)
    response["Cache-Control"] = "public, max-age=300" if cache else "no-store"
    response["Access-Control-Allow-Origin"] = "*"
    return response


def _error(error: str, description: str, status: int = 400) -> JsonResponse:
    return _json({"error": error, "error_description": description}, status=status)


class _ProfileView(View):
    profile: Optional[str] = None

    def get_profile(self):
        return _profile(self.profile)

    def dispatch(self, request, *args, **kwargs):
        try:
            profile = self.get_profile()
            # Registration and token endpoints are as site-bound as metadata;
            # a configured issuer alone otherwise never checks the Host.
            if profile is not None and canonical_resource(profile):
                issuer(request, profile)
            return super().dispatch(request, *args, **kwargs)
        except IssuerNotAllowed:
            logger.warning("MCP OAuth refused: Host %r or scheme does not match the profile issuer",
                           request.META.get("HTTP_HOST", ""))
            return _error("invalid_request", "This host is not an issuer of this server.")

    def options(self, request, *args, **kwargs):
        # Browser-based clients (Claude web, ChatGPT) preflight these.
        response = _json({})
        response["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
        response["Access-Control-Allow-Headers"] = "content-type, authorization"
        return response


# ── discovery ────────────────────────────────────────────────────────────────


class _RootDiscoverySelector:
    """Only unqualified root discovery uses request-derived strict site selection."""

    def get_profile(self):
        return _root_discovery_profile(self.request)


class ProtectedResourceView(_ProfileView):
    """RFC 9728: which authorization server protects this MCP endpoint, and its human-readable name.

    ``resource_name`` is the project's name (the one ``/agent-setup/prompt.md`` uses); the
    site's setup button reads it from here, so a client, the button and the page agree.
    """

    def get(self, request, *args, **kwargs):
        from django_cfg.core.state import get_current_config
        from django_cfg.modules.django_mcp.distribution.setup import display_name

        profile = self.get_profile()
        if profile is None:
            return _error("not_found", "No OAuth-enabled MCP profile.", status=404)
        config = get_current_config()
        return _json(
            {
                "resource": resource_url(request, profile),
                "resource_name": display_name(config, getattr(config, "mcp", None)),
                "authorization_servers": [issuer(request, profile)],
                "bearer_methods_supported": ["header"],
            },
            cache=True,
        )


class RootProtectedResourceView(_RootDiscoverySelector, ProtectedResourceView):
    """Root RFC 9728 document selected by the exact site Host."""


class AuthorizationServerView(_ProfileView):
    """RFC 8414: where to register, authorize and fetch tokens."""

    def get(self, request, *args, **kwargs):
        profile = self.get_profile()
        if profile is None:
            return _error("not_found", "No OAuth-enabled MCP profile.", status=404)
        base = resource_url(request, profile).rstrip("/")
        return _json(
            {
                "issuer": issuer(request, profile),
                "authorization_endpoint": f"{base}/oauth/authorize/",
                "token_endpoint": f"{base}/oauth/token/",
                "registration_endpoint": f"{base}/oauth/register/",
                "response_types_supported": ["code"],
                "grant_types_supported": ["authorization_code", "refresh_token"],
                "code_challenge_methods_supported": ["S256"],
                "token_endpoint_auth_methods_supported": ["none"],
                **({"client_id_metadata_document_supported": True} if _cimd_enabled(profile) else {}),
                # RFC 9207: every authorization response carries `iss`. It is
                # NOT advertised: Codex then insists on `iss` yet drops it from
                # its loopback callback ("response missing required issuer"),
                # so the flag would only lock that client out.
            },
            cache=True,
        )


class RootAuthorizationServerView(_RootDiscoverySelector, AuthorizationServerView):
    """Root RFC 8414 document selected by the exact site Host."""


# ── registration, authorization, tokens ─────────────────────────────────────


def _body(request) -> dict:
    import json

    if "json" in (request.content_type or ""):
        try:
            data = json.loads(request.body or b"{}")
        except ValueError:
            return {}
        return data if isinstance(data, dict) else {}
    return {k: v for k, v in request.POST.items()}


def _registers_too_often(request) -> bool:
    """The token route has no such limit: a guess costs the same one signature and cannot succeed, and many people share an assistant's address."""
    from django_cfg.modules.django_mcp.distribution.setup_code import _bump

    who = hashlib.sha256((get_client_ip(request) or "").encode()).hexdigest()[:24]
    try:
        return _bump(f"django_cfg.mcp.oauth.register.{who}", 600) > REGISTER_PER_10_MIN
    except Exception:  # noqa: BLE001 - nothing is stored by a registration, so a cache that is down closes no door
        logger.warning("MCP OAuth: registrations are not counted, the cache does not answer", exc_info=True)
        return False


@method_decorator(csrf_exempt, name="dispatch")
class RegisterView(_ProfileView):
    """RFC 7591 for public clients. Nothing is stored: the id is signed."""

    def post(self, request, *args, **kwargs):
        if self.get_profile() is None:
            return _error("not_found", "No OAuth-enabled MCP profile.", status=404)
        if _registers_too_often(request):
            response = _error("rate_limited", "Too many registrations from this address. Try again later.", status=429)
            response["Retry-After"] = "600"
            return response
        body = _body(request)
        uris = body.get("redirect_uris")
        if not isinstance(uris, list) or not uris or not all(isinstance(u, str) for u in uris):
            return _error("invalid_client_metadata", "redirect_uris is required.")
        if len(uris) > MAX_REDIRECTS or not all(allowed_redirect(u) for u in uris):
            return _error("invalid_redirect_uri", "redirect_uris must be a known client's callback or loopback.")
        name = body.get("client_name") if isinstance(body.get("client_name"), str) else "MCP client"
        name = name[:80]
        client_id = seal({"typ": "client", "uris": uris, "name": name})
        return _json(
            {
                "client_id": client_id,
                "client_name": name,
                "redirect_uris": uris,
                "grant_types": ["authorization_code", "refresh_token"],
                "response_types": ["code"],
                "token_endpoint_auth_method": "none",
            },
            status=201,
        )


class AuthorizeView(_ProfileView):
    """Validate the request and hand it, signed, to the project's consent page."""

    def get(self, request, *args, **kwargs):
        profile = self.get_profile()
        if profile is None:
            return _error("not_found", "No OAuth-enabled MCP profile.", status=404)
        q = request.GET
        strict_resource = canonical_resource(profile)
        if strict_resource and q.get("resource") != strict_resource:
            return _error("invalid_target", "OAuth resource does not match the canonical protected resource.")
        client = resolve_client(q.get("client_id"), profile, get_client_ip(request))
        uris = (client or {}).get("uris") or []
        # A metadata-document client must name its redirect_uri (it may list several, on any loopback port).
        redirect_uri = q.get("redirect_uri") or ("" if (client or {}).get("cimd") else (uris[0] if uris else ""))
        challenge = q.get("code_challenge") or ""
        if not (
            client
            and redirect_allowed(client, redirect_uri)
            and q.get("response_type") == "code"
            and q.get("code_challenge_method") == "S256"
            and len(challenge) >= 43
        ):
            return _error("invalid_request", "Unknown client, redirect_uri, or PKCE S256 missing.")
        # Not compressed, so the consent page can read `name` and `dest` for display
        # (base64 JSON before the first ":"). Safe: the page only DISPLAYS them; the
        # grant is made by /oauth/approve/, which verifies this same signature and uses
        # its own `uri`. Editing the display breaks the signature, so a forged display
        # cannot ride on a genuine grant, and a genuine request always shows its real
        # destination (`dest` is derived from the validated `uri` right here).
        consent = seal(
            {
                "typ": "request",
                "cid": q.get("client_id"),
                "name": client.get("name") or "MCP client",
                "uri": redirect_uri,
                "dest": destination(redirect_uri),
                # Metadata-document clients: the host that published the document, the one verified identity
                # (the name is self-declared). Absent for registered clients.
                **({"via": urlparse(q.get("client_id")).hostname} if client.get("cimd") else {}),
                "ch": challenge,
                "st": q.get("state") or "",
                "prof": profile.name,
                **({"res": strict_resource} if strict_resource else {}),
                "iss": issuer(request, profile),
                "exp": time.time() + REQUEST_TTL,
            },
            compress=False,
        )
        consent_url = consent_page(profile.oauth, request)
        return HttpResponseRedirect(
            consent_target(consent_url, {"request": consent, "client": client.get("name") or "MCP client"})
        )


#: Where the frontend mounts ``McpConsentPage`` (``@djangocfg/widget-mcp``) unless ``oauth_consent_url`` says otherwise.
DEFAULT_CONSENT_PATH = "/connect/mcp/authorize"


def consent_page(oauth, request=None) -> str:
    """The page that approves a request: the configured URL, else ``/connect/mcp/authorize`` on the request's site."""
    if oauth.consent_url:
        return oauth.consent_url
    from django_cfg.core.site import site_for

    return site_for(request).url(DEFAULT_CONSENT_PATH)


def consent_target(consent_url: str, params: dict) -> str:
    """``consent_url`` with ``params`` in its fragment: the browser never sends a fragment, so no server logs the
    signed request. ``page`` → ``page#request=…``; ``page#section`` → ``page#section?request=…``."""
    query = urlencode(params)
    if "#" not in consent_url:
        return f"{consent_url}#{query}"
    return f"{consent_url}{'&' if '?' in consent_url.split('#', 1)[1] else '?'}{query}"


def _with_params(uri: str, params: dict) -> str:
    return f"{uri}{'&' if '?' in uri else '?'}{urlencode({k: v for k, v in params.items() if v})}"


class ApproveView(APIView):
    """The consent page posts here with the signed-in user's own credentials.

    Body ``{"request": <from authorize>, "allow": true|false}``. Answers
    ``{"redirect_to": <client callback>}``: with a code bound to this user, or
    with ``error=access_denied``. The page navigates there.

    ``allow`` must be a JSON boolean that the user chose: only ``true`` grants,
    ``false`` denies, anything else (missing, ``"true"``, ``1``, ``null``) is a
    400 with no redirect, so a page cannot grant by omission.
    """

    # Out of every OpenAPI document whatever the project's DEFAULT_SCHEMA_CLASS: DRF drops a view whose
    # schema is None before drf-spectacular asserts its AutoSchema (check --deploy, drf_spectacular.E001).
    schema = None

    authentication_classes = OWN_SIGN_IN
    permission_classes = [IsAuthenticated]
    profile: Optional[str] = None

    def post(self, request, *args, **kwargs):
        payload = unseal(request.data.get("request"), "request")
        profile = _profile(payload.get("prof")) if payload else None
        if not payload or profile is None:
            return Response(
                {"error": "invalid_request", "error_description": "The request expired or is not valid. Start again."},
                status=400,
            )
        if self.profile is not None and profile.name != self.profile:
            return Response({"error": "invalid_request", "error_description": "Wrong OAuth profile."}, status=400)
        strict_resource = canonical_resource(profile)
        if strict_resource:
            try:
                actual_issuer = issuer(request, profile)
            except IssuerNotAllowed:
                return Response({"error": "invalid_request", "error_description": "Wrong site issuer."}, status=400)
            if payload.get("res") != strict_resource or payload.get("iss") != actual_issuer:
                return Response({"error": "invalid_request", "error_description": "Wrong OAuth resource."}, status=400)
        allow = request.data.get("allow") if hasattr(request.data, "get") else None
        if type(allow) is not bool:
            return Response(
                {"error": "invalid_request", "error_description": "`allow` must be true or false."},
                status=400,
            )
        if allow is False:
            target = _with_params(payload["uri"], {"error": "access_denied", "state": payload["st"], "iss": payload["iss"]})
            return Response({"redirect_to": target})
        # Use the session generation of the authenticated actor, not a
        # replacement generation read after a concurrent account restore.
        current = _active_user(request.user.pk)
        sg = session_generation(request.user)
        if current is None or session_generation(current) != sg:
            return Response({"error": "invalid_grant", "error_description": "Sign in again."}, status=401)
        kg = key_generation(request.user.pk)
        try:
            choice = connections.read_choice(request.data.get("choice"))
        except ValueError as exc:
            return Response({"error": "invalid_request", "error_description": str(exc)}, status=400)
        client = connections.GrantClient(payload.get("name") or "", payload.get("via") or payload.get("dest") or "", bool(payload.get("via")))
        try:
            row = connections.begin(profile, current, client, choice, "consent")
        except connections.GrantRefused as exc:
            return Response({"error": "refused", "error_description": exc.reason}, status=403)
        except connections.TermsUnavailable:
            return Response({"error": "unavailable", "error_description": "This cannot be decided right now. Try again."}, status=503)
        code = seal(
            {
                "typ": "code",
                "gid": str(row.pk),
                "kg": kg,
                "sg": sg,
                "cid": payload["cid"],
                "uri": payload["uri"],
                "ch": payload["ch"],
                "uid": request.user.pk,
                "prof": profile.name,
                **({"res": strict_resource} if strict_resource else {}),
                "exp": time.time() + CODE_TTL,
            }
        )
        logger.info("MCP OAuth: user %s allowed %r", request.user.pk, payload.get("name"))
        target = _with_params(payload["uri"], {"code": code, "state": payload["st"], "iss": payload["iss"]})
        return Response({"redirect_to": target})


@method_decorator(csrf_exempt, name="dispatch")
class TokenView(_ProfileView):
    def post(self, request, *args, **kwargs):
        profile = self.get_profile()
        if profile is None:
            return _error("not_found", "No OAuth-enabled MCP profile.", status=404)
        body = _body(request)

        def get(key: str) -> str:
            value = body.get(key)
            return value if isinstance(value, str) else ""

        grant = get("grant_type")
        strict_resource = canonical_resource(profile)
        if strict_resource and get("resource") != strict_resource:
            return _error("invalid_target", "OAuth token resource does not match the canonical protected resource.")

        if grant == "authorization_code":
            code = unseal(get("code"), "code")
            if not code or code.get("prof") != profile.name or code.get("cid") != get("client_id"):
                return _error("invalid_grant", "The code is not valid or has expired.")
            if strict_resource and code.get("res") != strict_resource:
                return _error("invalid_grant", "The OAuth code was issued for a different resource.")
            if get("redirect_uri") and get("redirect_uri") != code.get("uri"):
                return _error("invalid_grant", "redirect_uri does not match.")
            if challenge_for(get("code_verifier")) != code.get("ch"):
                return _error("invalid_grant", "PKCE verification failed.")
            user = _active_user(code.get("uid"), code)
            if user is None:
                return _error("invalid_grant", "The account is not active.")
            # Single use. Spent only after PKCE passed, so nobody without the verifier can burn it.
            # Refresh tokens are not rotated; key rotation or session cutoff revokes their generation.
            if not _spend_code(get("code")):
                return _error("invalid_grant", "The code was already used.")
            row = connections.start(code.get("gid"), profile, user)
            if row is None:
                return _error("invalid_grant", "The connection is not valid any more. Start again.")
            return _json(issue_tokens(
                profile, code["uid"], code["cid"],
                generation=(token_generation(code), _session_claim(code)), connection=row,
            ))

        if grant == "refresh_token":
            refresh = unseal(get("refresh_token"), "refresh")
            if not refresh or refresh.get("prof") != profile.name or not known_client_id(refresh.get("cid"), profile):
                return _error("invalid_grant", "The refresh token is not valid.")
            if strict_resource and refresh.get("res") != strict_resource:
                return _error("invalid_grant", "The refresh token is for a different resource.")
            user = _active_user(refresh.get("uid"), refresh)
            if user is None:
                return _error("invalid_grant", "The account is not active.")
            if "gid" in refresh:
                row = connections.find(refresh["gid"], profile, user.pk)
            elif profile.oauth.grant_terms:
                row = None  # it has no value, and only a new consent can give it one
            else:
                row = connections.adopt(get("refresh_token"), profile, user, (client_from_id(refresh.get("cid")) or {}).get("name") or "")
            if row is None:
                return _error("invalid_grant", "The connection was ended. Connect again.")
            if strict_resource and not _spend_refresh(get("refresh_token"), refresh):
                return _error("invalid_grant", "The refresh token was already used or cannot be verified.")
            return _json(issue_tokens(
                profile, refresh["uid"], refresh["cid"],
                generation=(token_generation(refresh), _session_claim(refresh)), connection=row,
            ))

        return _error("unsupported_grant_type", "Use authorization_code or refresh_token.")

