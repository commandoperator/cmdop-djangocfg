"""MCP registry tools as pydantic-ai tools for an agent run.

A remote app's tools (``remote.ProxyTool``) and local ``MCPTool``s live in
``tool_registry``. This module hands a chosen subset to a pydantic-ai ``Agent``.

**Deny by default.** The registry also holds operator tools (model queries, user
info). A chat for end users must never get them by accident, so at least one of
``prefix``, ``names`` or ``profile`` is required; several narrow together.

* the model-facing schema is the tool's MCP ``inputSchema``;
* the MCP user comes from ``context`` (an ``MCPContext``, or a callable returning one),
  never from the model's arguments;
* ``execute`` runs in a thread (it may be a blocking HTTP call);
* image blocks reach the model as ``BinaryContent`` (over ``max_image_bytes`` they are
  dropped with a note); other blocks become a short text line; an error result is
  returned as ``error: ...`` text so the model sees it;
* MCP annotations become a ``ToolMeta`` (``meta_from_annotations``) stamped like ``@llm_tool`` does.

``chat_mcp_tools`` is the same bridge for a chat kind, public ones included: tools by name only, the site fixed by
the turn's ``KindScope``, results redacted and quoted as untrusted text, a hook that adds UI payloads.
"""

from __future__ import annotations

import base64
import logging
from collections.abc import Callable, Iterable
from dataclasses import dataclass, replace
from io import BytesIO
from typing import Any
from urllib.parse import urlsplit

from asgiref.sync import sync_to_async

from django_cfg.modules.django_mcp.services.context import MCPContext
from django_cfg.modules.django_mcp.tools.base import tool_registry
from django_cfg.modules.django_mcp.tools.results import ToolResult

logger = logging.getLogger(__name__)

#: Inline image budget per tool call (decoded bytes).
DEFAULT_MAX_IMAGE_BYTES = 1_000_000


def meta_from_annotations(annotations: dict[str, Any] | None):
    """``ToolMeta`` for MCP annotations.

    ``readOnlyHint`` true -> category ``read`` (``openWorldHint`` does not change it: a web
    lookup is still a read); otherwise ``mutation``. ``customer_visible`` follows
    ``openWorldHint`` for a writer (it reaches outside this system). A tool with no
    annotations is a ``mutation``, the same safe default MCP clients apply.
    """
    from django_cfg.modules.django_llm.agent.tools.core._meta import ToolMeta

    hints = annotations or {}
    if hints.get("readOnlyHint"):
        return ToolMeta(category="read")
    return ToolMeta(category="mutation", customer_visible=bool(hints.get("openWorldHint")))


def _context(context: Any) -> MCPContext:
    value = context() if callable(context) and not isinstance(context, MCPContext) else context
    if isinstance(value, MCPContext):
        return value
    return MCPContext(user=value, request=None, session_key="agent", config=None)


def to_model_content(result: Any, max_image_bytes: int) -> Any:
    """A tool result as a pydantic-ai return value: text, or ``ToolReturn`` with images."""
    from pydantic_ai import BinaryContent, ToolReturn

    if not isinstance(result, ToolResult):
        return str(result)
    lines = [result.text] if result.text else []
    images: list[Any] = []
    for block in result.blocks:
        kind = block.get("type")
        if kind == "image":
            try:
                raw = base64.b64decode(block.get("data") or "", validate=True)
            except ValueError:
                lines.append("[image dropped: not valid base64]")
                continue
            if len(raw) > max_image_bytes:
                lines.append(f"[image dropped: {len(raw)} bytes is over the {max_image_bytes} byte limit]")
            else:
                images.append(BinaryContent(data=raw, media_type=block.get("mimeType") or "image/png"))
        elif kind == "resource_link":
            lines.append(f"[link: {block.get('name') or block.get('uri')}]")
        elif kind in ("audio", "resource"):
            lines.append(f"[{kind} block omitted]")
    text = "\n".join(lines)
    if result.is_error:
        return f"error: {text}"
    return ToolReturn(return_value=text, content=images) if images else text


def _in_worker(func: Callable[..., Any]) -> Callable[..., Any]:
    """Run ``func`` off the event loop. The worker thread is outside the request cycle, so nothing else closes the
    database connections it opened."""

    def work(*args: Any) -> Any:
        from django.db import close_old_connections

        close_old_connections()
        try:
            return func(*args)
        finally:
            close_old_connections()

    return sync_to_async(work, thread_sensitive=False)


def _make_tool(mcp_tool: Any, name: str, context: Any, max_image_bytes: int):
    async def call(**arguments: Any) -> Any:
        result = await _in_worker(mcp_tool.execute)(_context(context), arguments)
        return to_model_content(result, max_image_bytes)

    return _as_tool(mcp_tool, name, call, mcp_tool.input_schema, takes_ctx=False)


def _as_tool(mcp_tool: Any, name: str, call: Callable[..., Any], schema: Any, *, takes_ctx: bool):
    from pydantic_ai import Tool

    call.__name__ = name
    from django_cfg.modules.django_llm.agent.tools.core._meta import attach_meta

    attach_meta(call, meta_from_annotations(mcp_tool.annotations()))
    schema = schema or {"type": "object", "properties": {}}
    tool = Tool.from_schema(call, name=name, description=mcp_tool.description or name, json_schema=schema, takes_ctx=takes_ctx)
    # ``Tool`` is not a function: keep the meta where the plane looks for it on both.
    attach_meta(tool, meta_from_annotations(mcp_tool.annotations()))
    return tool


def mcp_tools(
    *,
    prefix: str | None = None,
    names: Iterable[str] | None = None,
    profile: Any = None,
    context: Any = None,
    strip_prefix: bool = True,
    max_image_bytes: int = DEFAULT_MAX_IMAGE_BYTES,
) -> list[Any]:
    """pydantic-ai tools for the registry tools that pass every given filter.

    ``names`` match the registry name (with the prefix). ``strip_prefix`` drops ``prefix``
    from the name the model sees. Raises ``ValueError`` when no filter is given.
    """
    wanted = None if names is None else set(names)
    if prefix is None and wanted is None and profile is None:
        raise ValueError("mcp_tools needs a prefix, names or a profile: refusing to expose the whole registry")
    tools = tool_registry.get_all_tools(_probe_context(context), profile=profile)
    out = []
    for tool in tools:
        if prefix is not None and not tool.name.startswith(prefix):
            continue
        if wanted is not None and tool.name not in wanted:
            continue
        if profile is not None and not profile.serves(tool):
            continue
        shown = tool.name[len(prefix):] if prefix and strip_prefix else tool.name
        out.append(_make_tool(tool, shown, context, max_image_bytes))
    return out


def _probe_context(context: Any) -> MCPContext | None:
    try:
        return _context(context) if context is not None else None
    except Exception:  # noqa: BLE001 - listing must not depend on a per-request callable
        return None


class McpToolProvider:
    """The agent plane's ``ToolProvider`` over ``mcp_tools`` (same filters, same refusal)."""

    def __init__(self, **options: Any) -> None:
        mcp_tools_check = {k: options.get(k) for k in ("prefix", "names", "profile")}
        if all(v is None for v in mcp_tools_check.values()):
            raise ValueError("McpToolProvider needs a prefix, names or a profile")
        self._options = options

    def get_tools(self) -> list[Any]:
        return mcp_tools(**self._options)

    def get_toolsets(self) -> list[Any]:
        from pydantic_ai.toolsets import FunctionToolset

        return [FunctionToolset(self.get_tools())]


@dataclass(frozen=True)
class McpCall:
    """What a ``chat_mcp_tools`` hook gets: one finished tool call."""

    name: str
    arguments: dict[str, Any]  # what the model sent: never trust an id or a site in it
    text: str  # the redacted result, before it is quoted as untrusted text
    is_error: bool = False


def site_request(site: str, user: Any = None) -> Any:
    """A request that carries the public Host of ``site`` (a ``core.site`` key) and nothing of the caller's.

    Tools read the site from ``context.request``. A detached answer outlives its real request, so the bridge builds one
    from the key fixed when the turn began. An empty or unknown key raises: a guessed site answers for another brand.
    """
    from django.contrib.auth.models import AnonymousUser
    from django.core.exceptions import DisallowedHost
    from django.core.handlers.wsgi import WSGIRequest

    from django_cfg.core.site import sites

    found = next((s for s in sites() if site and s.key == site), None)
    if found is None:
        raise ValueError(f"chat MCP tools: unknown site {site!r}; pass the turn's KindScope")
    url = urlsplit(found.site_url)
    secure = url.scheme == "https"
    request = WSGIRequest({
        "REQUEST_METHOD": "GET", "PATH_INFO": "/", "SCRIPT_NAME": "", "QUERY_STRING": "",
        "SERVER_PROTOCOL": "HTTP/1.1", "SERVER_NAME": url.hostname or "", "SERVER_PORT": str(url.port or (443 if secure else 80)),
        "HTTP_HOST": url.netloc, "wsgi.url_scheme": url.scheme, "wsgi.input": BytesIO(b""),
    })
    request.user = user if user is not None else AnonymousUser()
    request._django_cfg_site = found  # `site_for(request)`: this site, even when two sites share a host
    try:
        request.get_host()
    except DisallowedHost as err:
        raise ValueError(f"chat MCP tools: the host of site {site!r} is not in ALLOWED_HOSTS") from err
    return request


def chat_mcp_tools(
    scope: Any,
    *,
    names: Iterable[str],
    profile: str | None = None,
    on_result: Callable[[Any, McpCall], Any] | None = None,
    max_image_bytes: int = DEFAULT_MAX_IMAGE_BYTES,
) -> list[Any]:
    """MCP registry tools for a chat kind; call it in ``ChatKind.build_tools`` with the ``KindScope`` kept on the deps.

        build_tools=lambda deps: chat_mcp_tools(deps.scope, names=["catalog_search"], on_result=cards)

    * ``names`` is the whole allow-list. ``MCPTool.public`` and a profile's tool list are about the MCP endpoint and admit
      nothing here. An unknown name raises.
    * ``profile`` names the ``MCPProfile`` the tools run under (its caps, schema and model exposures). It is required when
      the project has several, so a visitor's chat never runs under the operator profile by default. The profile's key and
      ``rate_limit`` do not apply: the chat's own quotas do.
    * The user and the site come from ``scope``; see ``site_request``.
    * ``on_result(deps, McpCall)`` runs in the tool's thread (ORM allowed) and returns ``None`` (keep the text), a text for
      the model, or ``(text, payload)`` with a ``UiPayload`` or a list of them. If it raises, the model does not get the result.
    * The text the model reads is redacted and wrapped in ``untrusted``, errors included.
    """
    from django_cfg.modules.django_mcp import get_mcp_config

    if isinstance(names, str):
        raise ValueError("chat_mcp_tools: names is a list of tool names, not one string")
    config = get_mcp_config()
    profiles = getattr(config, "profiles", None) or {}
    if profile is None and len(profiles) > 1:
        raise ValueError(f"chat_mcp_tools: name the MCP profile to run under, one of {sorted(profiles)}")
    if profile is not None and profile not in profiles:
        raise ValueError(f"chat_mcp_tools: unknown MCP profile {profile!r}, expected one of {sorted(profiles)}")
    request = site_request(scope.site, scope.user)
    context = MCPContext(
        user=request.user, request=request, session_key=f"chat:{scope.thread_id}", config=config,
        profile=profiles[profile] if profile is not None else None,
    )
    out = []
    for name in dict.fromkeys(names):
        tool = tool_registry.get_tool(name)
        if tool is None:
            raise ValueError(f"chat_mcp_tools: no MCP tool named {name!r}")
        if tool.is_available(context):
            out.append(_chat_tool(tool, context, on_result, max_image_bytes))
    return out


def _chat_tool(mcp_tool: Any, context: MCPContext, on_result: Any, max_image_bytes: int):
    from pydantic_ai import ToolReturn

    from django_cfg.modules.django_llm.agent.chat.kind import untrusted

    def run(deps: Any, arguments: dict[str, Any]) -> Any:
        raw = mcp_tool.execute_with_redaction(context, arguments)
        result = raw if isinstance(raw, ToolResult) else ToolResult(str(raw))
        payload = None
        if on_result is not None:
            answer = on_result(deps, McpCall(mcp_tool.name, dict(arguments), result.text, result.is_error))
            text, payload = answer if isinstance(answer, tuple) else (answer, None)
            if text is not None:
                result = replace(result, text=text)
        content = to_model_content(result, max_image_bytes)
        if isinstance(content, ToolReturn):
            return replace(content, return_value=untrusted(content.return_value), metadata=payload)
        return ToolReturn(return_value=untrusted(content), metadata=payload)

    async def call(ctx: Any, /, **arguments: Any) -> Any:
        return await _in_worker(run)(ctx.deps, arguments)

    schema = mcp_tool.schema_for(context.profile) if context.profile is not None else mcp_tool.input_schema
    return _as_tool(mcp_tool, mcp_tool.name, call, schema, takes_ctx=True)
