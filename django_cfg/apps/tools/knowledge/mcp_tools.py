"""Optional private MCP document tools. Reuse the local KnowledgeService.

Local lexical search is the default. Explicit semantic profiles reuse
the same admitted question route as Harness. No generic ORM or document
mutation is granted by an MCP connection.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from django_cfg.modules.django_llm.agent.chat.knowledge import Caps, KbSession
from django_cfg.modules.django_llm.agent.chat.knowledge.base import KbError
from django_cfg.modules.django_mcp.exceptions import MCPPermissionDenied
from django_cfg.modules.django_mcp.tools.base import MCPTool, tool_registry
from django_cfg.modules.django_mcp.tools.results import ToolResult

from .access import KnowledgeAccess, group_access
from .backend import DatabaseKnowledgeBase
from .models import Revision
from .services import primary_alias
from .settings import knowledge_config

DENIED = "Knowledge tool not found or not permitted."
MAX_BYTES = 48_000
CAPS = Caps(tree_chars=8000, search_chars=6000, outline_chars=6000, read_budget_chars=12000)
KB_TOOL_NAMES = ("kb_tree", "kb_search", "kb_outline", "kb_read")


@dataclass(frozen=True)
class MCPKnowledgePrincipal:
    """Only server-resolved current identity and profile; no tool arguments."""
    user_id: object
    profile: str


def _grant(context, tool) -> KnowledgeAccess:
    """Check the current connector mode, profile and native permission on every call."""
    from django.contrib.auth import get_user_model
    from django.contrib.auth.models import Group, Permission
    from django.db import router
    from django.utils.module_loading import import_string
    from django_cfg.core.state import get_current_config

    cfg = knowledge_config()
    binding = cfg.mcp_binding
    if not cfg.enabled or cfg.mcp_access == "disabled" or binding is None:
        raise MCPPermissionDenied(DENIED)
    if context is None or not getattr(context.user, "is_authenticated", False):
        raise MCPPermissionDenied(DENIED)
    profile = getattr(context, "profile", None)
    root = get_current_config()
    mcp = getattr(root, "mcp", None)
    current = mcp.profiles.get(profile.name) if mcp and mcp.enabled and profile is not None else None
    if current is None or not current.serves(tool) or current.restricted_reads:
        raise MCPPermissionDenied(DENIED)
    User = get_user_model()
    alias = router.db_for_write(User)
    if any(router.db_for_read(model) != alias or router.db_for_write(model) != alias
           for model in (User, Group, Permission)):
        raise MCPPermissionDenied(DENIED)
    user = User._default_manager.using(alias).filter(pk=context.user.pk, is_active=True).first()
    if user is None or getattr(user, "is_deleted", False):
        raise MCPPermissionDenied(DENIED)
    if cfg.mcp_access == "staff" and not user.is_staff:
        raise MCPPermissionDenied(DENIED)
    if not user.has_perm("cfg_knowledge.access_mcp_knowledge"):
        raise MCPPermissionDenied(DENIED)
    # Real connector HTTP contexts must still be authenticated at return
    # time. This also fences a revoked OAuth session or rotated user key.
    request = getattr(context, "request", None)
    if request is None:
        # Internal Harness uses KnowledgeService directly. Do not project
        # a connector capability from an identity-only synthetic context.
        raise MCPPermissionDenied(DENIED)
    from django_cfg.modules.django_mcp.auth import authenticate, presented_credential

    fresh = authenticate(presented_credential(request), current, config=mcp)
    if fresh is None or not getattr(fresh, "is_authenticated", False) or fresh.pk != user.pk:
        raise MCPPermissionDenied(DENIED)
    if binding.access_resolver:
        grants = import_string(binding.access_resolver)(MCPKnowledgePrincipal(user.pk, current.name))
    else:
        grants = group_access(user.pk, binding)
    if type(grants) is not KnowledgeAccess or not grants.read:
        raise MCPPermissionDenied(DENIED)
    return KnowledgeAccess(grants.principal, read=grants.read)


class _ResponseFence(DatabaseKnowledgeBase):
    """Track actual revision paths materialized by this one bounded tool call."""

    def __init__(self, resolver, *, prepared=None, semantic_current=None):
        super().__init__(resolver, prepared=prepared)
        self._semantic_current = semantic_current
        self._observed: set[str] = set()

    def _vector_is_current(self, prepared):
        return (
            (self._semantic_current is None or self._semantic_current())
            and super()._vector_is_current(prepared)
        )

    def entries(self):
        rows = super().entries()
        self._observed.update(row.path for row in rows)
        return rows

    def search(self, *args, **kwargs):
        rows = super().search(*args, **kwargs)
        self._observed.update(row.path for row in rows)
        return rows

    def outline(self, path):
        rows = super().outline(path)
        self._observed.add(path)
        return rows

    def read(self, *args, **kwargs):
        page = super().read(*args, **kwargs)
        self._observed.add(page.path)
        return page

    def fence(self):
        grant = self._access()
        if not self._observed:
            return
        # An immutable revision path has collection/document/revision UUIDs.
        # Compare the exact current paths, not merely document or revision IDs.
        ids = [UUID(path.rsplit("/", 1)[1].removesuffix(".md")) for path in self._observed]
        current = set()
        for collection_id, document_id, revision_id in Revision.objects.using(primary_alias()).visible_to(
            grant.read
        ).filter(pk__in=ids).values_list("document__collection_id", "document_id", "pk"):
            current.add(f"{collection_id}/{document_id}/{revision_id}.md")
        if not self._observed.issubset(current):
            raise MCPPermissionDenied(DENIED)


class _Args(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, hide_input_in_errors=True)


class _Tree(_Args):
    path: str = Field(default="", max_length=500)
    depth: int = Field(default=2, ge=1, le=4)


class _Search(_Args):
    query: str = Field(min_length=1, max_length=4000)
    mode: Literal["auto", "lexical"] = Field(default="auto", description="Auto may prepare one paid query vector on an explicitly admitted profile; lexical never calls a provider")
    path_prefix: str = Field(default="", max_length=500)
    limit: int = Field(default=8, ge=1, le=15)


class _Outline(_Args):
    path: str = Field(min_length=1, max_length=500)


class _Read(_Outline):
    start_line: int = Field(default=1, ge=1, le=2_000_000)
    end_line: int | None = Field(default=None, ge=1, le=2_000_000)
    section: str | None = Field(default=None, max_length=300)


class KnowledgeMCPTool(MCPTool):
    public = False
    read_only = True
    destructive = False
    open_world = False

    def __init__(self, name, description, arguments, *, semantic_profiles=()):
        self.name = name
        self.description = description
        self.arguments = arguments
        self.input_schema = arguments.model_json_schema()
        # Freeze the advertised capability at registration. A running server
        # can revoke it immediately, but cannot silently turn a previously
        # local/read-only registered tool into a paid external operation.
        self._semantic_profiles = frozenset(semantic_profiles) if name == "kb_search" else frozenset()
        self.read_only = not self._semantic_profiles
        self.idempotent = self.read_only
        self.open_world = bool(self._semantic_profiles)

    def to_definition(self, profile=None):
        definition = super().to_definition(profile)
        if self._semantic_profiles and profile is not None and profile.name not in self._semantic_profiles:
            definition["annotations"].update(readOnlyHint=True, idempotentHint=True, openWorldHint=False)
        return definition

    def _semantic_allowed(self, context):
        cfg = knowledge_config()
        name = getattr(getattr(context, "profile", None), "name", None)
        return bool(cfg.enabled and cfg.mcp_access != "disabled" and cfg.embedding is not None
                    and name in self._semantic_profiles and name in cfg.mcp_semantic_profiles)

    def is_available(self, context):
        try:
            grant = _grant(context, self)
            return Revision.objects.using(primary_alias()).visible_to(grant.read).exists()
        except Exception:
            return False

    def execute(self, context, arguments):
        try:
            _grant(context, self)
        except Exception:
            raise MCPPermissionDenied(DENIED) from None
        try:
            parsed = self.arguments.model_validate(arguments)
        except ValidationError:
            return ToolResult("Invalid knowledge tool arguments.", is_error=True)
        try:
            data = parsed.model_dump()
            prepared = None
            semantic_current = None
            if self.name == "kb_search":
                mode = data.pop("mode")
                if mode == "auto" and self._semantic_allowed(context):
                    from .admission import prepare_query

                    connection = knowledge_config().embedding

                    def semantic_current():
                        return self._semantic_allowed(context) and knowledge_config().embedding == connection

                    def resolve_semantic():
                        return _grant(context, self) if semantic_current() else KnowledgeAccess()

                    prepared = prepare_query(data["query"], resolve_semantic, path_prefix=data["path_prefix"])

            base = _ResponseFence(lambda: _grant(context, self), prepared=prepared, semantic_current=semantic_current)
            session = KbSession(base, CAPS, precise_citations=True, result_chars=12000)
            result = getattr(session, self.name.removeprefix("kb_"))(**data)
            base.fence()
            if base.last_search_used_vector and semantic_current is not None and not semantic_current():
                raise MCPPermissionDenied(DENIED)
            if len(result.encode("utf-8")) > MAX_BYTES:
                return ToolResult("Knowledge response exceeds the limit; request a smaller range.", is_error=True)
            # A prepared request alone is not evidence that a vector rank
            # actually contributed. Report the actual retrieval mode.
            if self.name == "kb_search" and not result.startswith("Error:"):
                label = "hybrid (semantic + lexical)" if base.last_search_used_vector else "lexical (local)"
                result = f"Retrieval: {label}.\n" + result
            return ToolResult(result, is_error=result.startswith("Error:"))
        except MCPPermissionDenied:
            raise MCPPermissionDenied(DENIED) from None
        except (KbError, ValueError):
            return ToolResult("Knowledge document not found or request invalid.", is_error=True)
        except Exception:
            return ToolResult("Knowledge read unavailable.", is_error=True)


def register():
    """Register once without silently replacing a project-owned tool."""
    definitions = (
        ("kb_tree", "Browse admitted approved knowledge documents.", _Tree),
        ("kb_search", "Search admitted documents. Auto uses local lexical retrieval and, on explicitly enabled profiles with an admitted budget, may send one paid query to the embedding provider. Use lexical mode for local-only search. Open matching ranges with kb_read.", _Search),
        ("kb_outline", "Navigate the headings of one admitted revision.", _Outline),
        ("kb_read", "Read bounded lines or a section of an admitted immutable revision.", _Read),
    )
    semantic_profiles = knowledge_config().mcp_semantic_profiles
    tools = [KnowledgeMCPTool(*definition, semantic_profiles=semantic_profiles) for definition in definitions]
    for tool in tools:
        current = tool_registry._tools.get(tool.name)  # local registration only; no remote provider lookup
        if current is not None and type(current) is not KnowledgeMCPTool:
            raise RuntimeError("Knowledge MCP tool name conflicts with a registered project tool.")
    for tool in tools:
        tool_registry.register(tool)
