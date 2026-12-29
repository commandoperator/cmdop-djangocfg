"""`web_open` and `web_find`: the two tools through which an agent reads web pages.

A chat gets them with `ChatKind(web=True)`. For an agent without a chat, a schedule or a worker, where nobody types an address, the project's code names
the hosts:

    Agent(model, tools=[*my_tools, *web_tools(hosts=["docs.example.com"])])

There the project vouches for the hosts: nothing keeps the agent's other data away from them.
"""

from __future__ import annotations

import logging
from collections.abc import Callable, Iterable
from typing import Any

from django_cfg.modules.django_llm.agent.tools.core import ToolMeta, attach_meta
from django_cfg.modules.django_llm.agent.trace import ToolRole, ToolTrace

from .fetch import why_closed
from .session import PAGES_AN_ANSWER, ListedHosts, WebSession
from .shelf import Shelf
from .stored import WEB_FIND, WEB_OPEN

log = logging.getLogger(__name__)

#: The tools say their places themselves while they run, so nothing is declared from the arguments: they are the model's word.
#: The label is read only where there is no place: a call that named no page.
TRACE = {name: ToolTrace("Looking at a web page", role=ToolRole.READ) for name in (WEB_OPEN, WEB_FIND)}
_META = ToolMeta(category="read", public=True)


def tools_of(session: WebSession) -> list[Callable[..., Any]]:
    async def web_open(page: str, link: int | None = None, part: int = 1) -> str:
        """Open a web page and read it as text. Links stand in it as numbers: [5]. You cannot open an address you made up, press buttons or fill in forms.

        Args:
            page: An address as the person wrote it, or the id of a page opened before, like k7m.
            link: Number of a link on that page: opens where it leads.
            part: Long pages come in parts. The part of the page that opens.
        """
        return await session.open(page, link, part)

    async def web_find(page: str, text: str) -> str:
        """Find words in all parts of a page that is open. Use it before you say that something is not there.

        Args:
            page: The id of the page, like k7m.
            text: A word or a few, in the page's language.
        """
        return await session.find(page, text)

    for tool in (web_open, web_find):
        attach_meta(tool, _META)
    return [web_open, web_find]


def web_tools(hosts: Iterable[str], *, pages: int = PAGES_AN_ANSWER) -> list[Callable[..., Any]]:
    """The tools for an agent without a chat: any page of the listed hosts and no other. Make them anew for each run: `pages` counts for one list.
    An empty list, and a line in the log, where this server may open no page at all."""
    door = ListedHosts(hosts)
    both = [name for host in door.hosts for name in (host, f"www.{host}")]
    if why := why_closed():
        log.warning("web_tools: no tools: %s", why)
        return []
    return tools_of(WebSession(door, Shelf(), pages=pages, listed=both))


__all__ = ["TRACE", "tools_of", "web_tools"]
