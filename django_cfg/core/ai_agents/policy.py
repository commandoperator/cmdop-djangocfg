"""Pure pieces of the AI agent policy: robots.txt text, header merge, identification.

No Django settings are read here except through ``get_policy()``; everything
else takes its inputs as arguments, so tests need no request cycle.
"""

from __future__ import annotations

import re
from typing import TYPE_CHECKING, Iterable, Optional
from urllib.parse import urljoin, urlsplit

from .tokens import (
    AI_AGENT_ROBOTS_TOKENS,
    COMMERCIAL_CONTENT_SIGNAL,
    COMMERCIAL_CONTENT_USAGE,
    CONTENT_SIGNAL,
    CONTENT_USAGE,
    IDENTIFIED_AGENT_UA_TOKENS,
    OPENAI_SIGNATURE_AGENT_HOSTS,
    ROBOTS_AI_DIRECTIVES,
    TRAINING_ROBOTS_TOKENS,
)

if TYPE_CHECKING:
    from django.http import HttpRequest

    from django_cfg.models.django.ai_agents import AIAgentPolicy

# Never refused: health checks (orchestrators), robots.txt (a 4xx robots.txt reads as
# "no rules" to a crawler and would invert the policy), the well-known files and the
# policy endpoint itself.
ALWAYS_EXEMPT_PREFIXES: tuple[str, ...] = ("/healthz", "/robots.txt", "/.well-known/", "/cfg/ai-agents/")

POLICY_ENDPOINT = "/cfg/ai-agents/"


def get_policy() -> "AIAgentPolicy":
    """The active config's policy, or a default one (env-aware) when none is registered."""
    from django_cfg.core.state.registry import get_current_config
    from django_cfg.models.django.ai_agents import AIAgentPolicy

    config = get_current_config()
    policy = getattr(config, "ai_agents", None) if config is not None else None
    return policy if policy is not None else AIAgentPolicy()


# ---------------------------------------------------------------------------
# Policy URL
# ---------------------------------------------------------------------------

def resolve_policy_url(policy: "AIAgentPolicy", site_url: Optional[str]) -> Optional[str]:
    """Absolute policy URL. A path lives on the frontend, so it joins the site's URL, not the API host."""
    url = policy.policy_url
    if not url or url.startswith(("http://", "https://")):
        return url
    if not site_url:
        return url
    return urljoin(site_url.rstrip("/") + "/", url.lstrip("/"))


def site_url_for(request: Optional["HttpRequest"]) -> Optional[str]:
    try:
        from django_cfg.core.site import site_for

        return site_for(request).site_url
    except Exception:  # noqa: BLE001 - no config registered (bare tests, management shells)
        return None


def notice_sentence_text(notice: str, policy_url: Optional[str]) -> str:
    """The notice with the policy link as plain text: what a 403 body says."""
    return f"{notice} See {policy_url}" if policy_url else notice


# ---------------------------------------------------------------------------
# robots.txt
# ---------------------------------------------------------------------------

def render_robots_txt(
    policy: "AIAgentPolicy",
    *,
    policy_url: Optional[str] = None,
    sitemaps: Iterable[str] = (),
    tokens: Iterable[str] | None = None,
) -> str:
    """robots.txt for deny mode: one group for the AI tokens, signals in the ``*`` group.

    The ``*`` group always allows ``/``: search engines and people stay welcome.
    In allow mode this returns an empty string (nothing is emitted).
    """
    if not policy.denies:
        return ""
    commercial = policy.mode == "protect-commercial"
    if tokens is None:
        tokens = TRAINING_ROBOTS_TOKENS if commercial else AI_AGENT_ROBOTS_TOKENS
    description = (
        "AI search and personal assistants may read public pages. AI training is prohibited."
        if commercial else "automated access by AI agents is not permitted."
    )
    lines = [f"# AI agent policy: {description}"]
    if policy_url:
        lines.append(f"# Policy: {policy_url}")
    lines.append("")
    lines.extend(f"User-agent: {token}" for token in tokens)
    lines.extend(["Disallow: /", ""])
    lines.extend([
        "User-agent: *",
        f"Content-Signal: {COMMERCIAL_CONTENT_SIGNAL if commercial else CONTENT_SIGNAL}",
        f"Content-Usage: {COMMERCIAL_CONTENT_USAGE if commercial else CONTENT_USAGE}",
        "Allow: /",
    ])
    sitemaps = list(sitemaps)
    if sitemaps:
        lines.append("")
        lines.extend(f"Sitemap: {url}" for url in sitemaps)
    return "\n".join(lines) + "\n"


def tdmrep_document() -> list[dict]:
    """W3C TDMRep ``/.well-known/tdmrep.json``: TDM rights reserved for the whole site."""
    return [{"location": "/", "tdm-reservation": 1}]


# ---------------------------------------------------------------------------
# Header merge
# ---------------------------------------------------------------------------

def merge_directives(existing: Optional[str], extra: Iterable[str]) -> str:
    """Comma list union, existing order first, case-insensitive duplicates dropped."""
    out: list[str] = []
    seen: set[str] = set()
    for item in [*(existing or "").split(","), *extra]:
        item = item.strip()
        if item and item.lower() not in seen:
            seen.add(item.lower())
            out.append(item)
    return ", ".join(out)


def apply_headers(response, policy_url: Optional[str], *, commercial: bool = False) -> None:
    """Add the policy headers; an existing value is merged or kept, never replaced."""
    if not commercial:
        response["X-Robots-Tag"] = merge_directives(response.get("X-Robots-Tag"), ROBOTS_AI_DIRECTIVES)
    if not response.has_header("Content-Usage"):
        response["Content-Usage"] = COMMERCIAL_CONTENT_USAGE if commercial else CONTENT_USAGE
    if not response.has_header("tdm-reservation"):
        response["tdm-reservation"] = "1"
    if policy_url:
        link = f'<{policy_url}>; rel="terms-of-service"'
        existing = response.get("Link")
        if not existing:
            response["Link"] = link
        elif link not in existing:
            response["Link"] = f"{existing}, {link}"


# ---------------------------------------------------------------------------
# Identification (refuse_identified)
# ---------------------------------------------------------------------------

_UA_TOKEN = re.compile(
    r"(?:^|[\s;(,])(" + "|".join(re.escape(t) for t in IDENTIFIED_AGENT_UA_TOKENS) + r")(?=$|[/\s;),])",
    re.IGNORECASE,
)


def ua_agent_token(user_agent: str) -> Optional[str]:
    """The identified-agent product token in a User-Agent, matched as a token, not a substring."""
    match = _UA_TOKEN.search(user_agent or "")
    return match.group(1) if match else None


def signature_agent_host(header: Optional[str]) -> Optional[str]:
    """Host named by a ``Signature-Agent`` header (an RFC 8941 string, quoted or not)."""
    if not header:
        return None
    value = header.strip().split(",")[0].strip().strip('"')
    host = urlsplit(value if "://" in value else f"https://{value}").hostname
    return host.lower() if host else None


def verify_web_bot_auth(request: "HttpRequest") -> Optional[bool]:
    """Verify an RFC 9421 Web Bot Auth signature. Not implemented: always None (unverified).

    TODO: fetch the agent's key directory
    (``<Signature-Agent>/.well-known/http-message-signatures-directory``), cache it, and
    verify ``Signature`` / ``Signature-Input`` over the covered components (``@authority``,
    ``signature-agent``), including ``created``/``expires``. Return True only on a valid
    signature from a listed key, False on an invalid one. Until then the header alone is
    trusted only with ``trust_unverified_signature_agent=True``.
    """
    return None


def verify_claude_agent_ip(request: "HttpRequest") -> Optional[bool]:
    """Check the caller IP against Anthropic's published agent ranges. Not implemented: None.

    TODO: load https://claude.com/.well-known/sail (cached, refreshed daily, never fetched
    on the request path) and test ``REMOTE_ADDR`` (already the real client IP behind
    RealIPMiddleware). The refusal does not wait for it: a client that names itself
    Claude-Agent is refused on that claim alone; a spoofed claim refuses only the spoofer.
    """
    return None


def identified_agent(request: "HttpRequest", policy: "AIAgentPolicy") -> Optional[str]:
    """Why this request is an identified AI agent the policy refuses, or None."""
    token = ua_agent_token(request.META.get("HTTP_USER_AGENT", ""))
    if token:
        return token
    host = signature_agent_host(request.META.get("HTTP_SIGNATURE_AGENT"))
    if host in OPENAI_SIGNATURE_AGENT_HOSTS:
        verified = verify_web_bot_auth(request)
        if verified or (verified is None and policy.trust_unverified_signature_agent):
            return f"Signature-Agent {host}"
    return None


def is_exempt(path: str, policy: "AIAgentPolicy") -> bool:
    return any(path.startswith(prefix) for prefix in (*ALWAYS_EXEMPT_PREFIXES, *policy.refuse_exempt_paths))
