"""Setup instructions an assistant fetches and follows (``/agent-setup/prompt.md``).

The site's "Copy setup prompt" button copies one line: "Fetch and follow the setup
instructions for <name> from <origin>/agent-setup/prompt.md". This page is what the
agent reads: how to add the endpoint with the line's setup code (``setup_code.py``) or sign in with
OAuth, and verify with one read. The per-client sections come from the shared client matrix (``clients.py``).

Served automatically for the project's OAuth profile (``public`` first, else the
first OAuth profile); ``publish_setup_prompt`` only overrides the profile, the name
and a fixed public origin. The page is the same for every visitor: no cookies, no
keys, nothing of the user. Without an OAuth profile it is 404.
"""

import re
from pathlib import Path
from string import Template
from urllib.parse import urlsplit

from django.http import HttpResponse, HttpResponseNotFound
from django.views.decorators.http import require_safe

from django_cfg.core.state import get_current_config
from django_cfg.modules.django_mcp.distribution import clients

_TEMPLATE = Path(__file__).with_name("agent-setup.md.tmpl")
_PATH = re.compile(r"/[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*/?")
_UNSAFE = re.compile(r"[^\w .()&'-]+")


def setup_profile(mcp):
    """The OAuth profile the page describes, or ``None``."""
    if mcp is None or not getattr(mcp, "enabled", False):
        return None
    setup = getattr(mcp, "setup", None)
    if setup is not None:
        names = [setup.profile]
    else:
        names = ["public"] + sorted(n for n in mcp.profiles if n != "public")
    for name in names:
        profile = mcp.profiles.get(name)
        if profile and profile.oauth and profile.tools and _PATH.fullmatch(profile.path or ""):
            return profile
    return None


def display_name(config, mcp) -> str:
    """``publish_setup_prompt``'s name, else the project's, as one plain line."""
    name = mcp.setup.display_name if getattr(mcp, "setup", None) else getattr(config, "project_name", "") or ""
    return " ".join(_UNSAFE.sub(" ", name).split())[:80] or "this site"


def alias_for(name: str) -> str:
    """``"Car APIs (EU)"`` → ``car-apis-eu``: the name a client registers the server under."""
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:32].strip("-")
    return slug or "mcp"


@require_safe
def mcp_setup_prompt(request):
    from django_cfg.modules.django_mcp.oauth import IssuerNotAllowed, issuer, resource_url

    config = get_current_config()
    mcp = getattr(config, "mcp", None)
    profile = setup_profile(mcp)
    if profile is None:
        return HttpResponseNotFound()
    setup = getattr(mcp, "setup", None)
    if setup is not None:
        if request.get_host().lower() != urlsplit(setup.public_origin).netloc.lower():
            return HttpResponseNotFound()
        origin = setup.public_origin
    else:
        try:
            origin = issuer(request, profile)
        except IssuerNotAllowed:
            return HttpResponseNotFound()
    name = display_name(config, mcp)
    alias = alias_for(name)
    endpoint = resource_url(request, profile)
    values = clients.values_for(name, alias, endpoint)
    markdown = Template(_TEMPLATE.read_text(encoding="utf-8")).substitute(
        name=name,
        alias=alias,
        endpoint=endpoint,
        origin=origin,
        host=urlsplit(origin).netloc,
        chat_block=clients.chat_block(values),
        client_sections=clients.client_sections(values),
    )
    return HttpResponse(
        markdown,
        content_type="text/markdown; charset=utf-8",
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )
