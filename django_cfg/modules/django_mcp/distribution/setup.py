"""Public, credential-free description of how to connect an assistant (``/agent-setup/prompt.md``).

Opt-in: ``MCPConfigBuilder.publish_setup_prompt(...)``. The page is the same for
every visitor (no cookies, no keys), names one profile's endpoint, and describes
rather than commands: agents treat fetched pages as untrusted, so a copied
setup prompt must not depend on them obeying it.
"""

import re
from pathlib import Path
from string import Template
from urllib.parse import urlsplit

from django.http import HttpResponse, HttpResponseNotFound
from django.views.decorators.http import require_safe

from django_cfg.core.state import get_current_config

_TEMPLATE = Path(__file__).with_name("agent-setup.md.tmpl")
_PATH = re.compile(r"/[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*/?")


def setup_profile(mcp):
    """The profile a configured setup page may publish, or ``None``.

    Only an OAuth profile with restricted reads and an explicit tool list: the page
    is public, so it must not advertise a surface that serves every tool.
    """
    setup = getattr(mcp, "setup", None) if mcp is not None and getattr(mcp, "enabled", False) else None
    profile = mcp.profiles.get(setup.profile) if setup else None
    if not (
        profile
        and profile.oauth
        and profile.restricted_reads
        and profile.tools
        and "*" not in profile.tools
        and _PATH.fullmatch(profile.path or "")
    ):
        return None
    return profile


@require_safe
def mcp_setup_prompt(request):
    mcp = getattr(get_current_config(), "mcp", None)
    profile = setup_profile(mcp)
    if profile is None or request.get_host().lower() != urlsplit(mcp.setup.public_origin).netloc.lower():
        return HttpResponseNotFound()
    endpoint = f"{mcp.setup.public_origin}/{profile.path.strip('/')}/"
    markdown = Template(_TEMPLATE.read_text(encoding="utf-8")).substitute(name=mcp.setup.display_name, endpoint=endpoint)
    return HttpResponse(
        markdown,
        content_type="text/markdown; charset=utf-8",
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )
