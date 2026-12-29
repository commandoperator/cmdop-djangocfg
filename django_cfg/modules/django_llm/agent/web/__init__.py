"""A web reader for agents: a safe GET (``fetch``) and a page as text with numbered links (``text``).

Nothing is imported here: ``text`` needs lxml only, ``fetch`` httpx and Django's cache. No database, no chat, no pydantic-ai. On top of them the two tools of a chat (``tools``, ``session``, ``policy``).
See ``@docs/web-reader.md`` and ``@docs/chat-tools.md``.
"""
