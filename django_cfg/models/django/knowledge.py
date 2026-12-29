"""Optional database document knowledge base; no provider or network activity by default."""

import re
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator, model_validator


class KnowledgeEmbeddingConfig(BaseModel):
    """Explicit approved connection and existing finite allocation; no model knob."""

    model_config = ConfigDict(extra="forbid", frozen=True, hide_input_in_errors=True)
    api_key: SecretStr = Field(repr=False, description="Server-side API key of the approved embedding connection")
    allocation_id: UUID = Field(description="Existing finite embedding allocation")
    provider_scope: str = Field(
        min_length=1, max_length=128, pattern=r"^[A-Za-z0-9][A-Za-z0-9._:/@-]*$",
        description="Identifier of the approved provider connection the allocation is booked against",
    )

    @field_validator("api_key")
    @classmethod
    def explicit_key(cls, value):
        raw = value.get_secret_value()
        if not raw or raw != raw.strip() or any(ord(c) < 32 or ord(c) > 126 for c in raw):
            raise ValueError("Knowledge embeddings require an explicit nonempty credential.")
        return value


class KnowledgeBindingConfig(BaseModel):
    """Bind a ready chat to database knowledge using server-derived grants.

    Either map existing Django Group names to collection keys, or use a
    trusted host resolver for organisation/object permissions. The groups
    path derives read-only access from the current active user. It never
    grants all collections to staff/superusers. Storage is enabled separately.
    """

    model_config = ConfigDict(extra="forbid", frozen=True, hide_input_in_errors=True)
    access_resolver: str | None = Field(default=None, min_length=3, max_length=300, description="Dotted import path of a trusted host grant resolver")
    group_collections: dict[str, tuple[str, ...]] = Field(default_factory=dict, max_length=100, description="Existing Django group names mapped to allowed collection keys")
    authenticated_collections: tuple[str, ...] = Field(default=(), max_length=100, description="Explicit common collections for every active authenticated user")

    @field_validator("access_resolver")
    @classmethod
    def dotted_path(cls, value: str | None) -> str | None:
        if value is not None and not re.fullmatch(r"[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)+", value, flags=re.ASCII):
            raise ValueError("Knowledge access resolver must be a dotted Python import path.")
        return value

    @model_validator(mode="after")
    def one_scope_policy(self):
        has_groups = bool(self.group_collections or self.authenticated_collections)
        if bool(self.access_resolver) == has_groups:
            raise ValueError("Choose a host knowledge resolver or explicit Django group/common collection mappings.")
        for group, keys in self.group_collections.items():
            if not group.strip() or len(group) > 150 or len(keys) > 100 or not keys:
                raise ValueError("Knowledge group mappings must use named groups and bounded nonempty collections.")
        keys = set(self.authenticated_collections)
        for selected in self.group_collections.values():
            keys.update(selected)
        if len(keys) > 1000 or any(not re.fullmatch(r"[a-zA-Z0-9_-]{1,100}", key) for key in keys):
            raise ValueError("Knowledge collection mappings require valid stable collection keys.")
        return self


class KnowledgeConfig(BaseModel):
    """Install the database knowledge app on the project's PostgreSQL/pgvector write database.

    This is independent of ChatConfig.knowledge (disk files) and ChatConfig.vectors
    (thread message search). Enabling storage does not authorize an embedding call.
    """

    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)

    enabled: bool = Field(default=True, description="Install the optional knowledge app")
    require_review: bool = Field(default=False, description="Default save creates a candidate instead of publishing")
    admin: bool = Field(default=True, description="The knowledge screens of the Django admin and their menu entry; False for a project with screens of its own")
    admin_binding: KnowledgeBindingConfig | None = Field(default=None, description="Optional narrower staff administration scope; ordinary staff model permissions apply to the whole library by default")
    mcp_access: Literal["disabled", "staff", "users"] = Field(default="disabled", description="Independent opt-in for direct MCP knowledge reads")
    mcp_binding: KnowledgeBindingConfig | None = Field(default=None, description="Explicit server-owned MCP collection scope; never inherited from chat")
    mcp_semantic_profiles: tuple[str, ...] = Field(default=(), max_length=100, description="Explicit MCP profiles allowed to prepare one paid search vector using the existing approved allocation")
    auto_index: bool = Field(default=True, description="Automatically index public approved revisions through existing RQ when an embedding allocation is configured")
    embedding: KnowledgeEmbeddingConfig | None = Field(default=None, description="Explicit approved embedding connection; no ambient credential or automatic credit")
    max_document_bytes: int = Field(default=256_000, ge=1, le=2_000_000, description="Bound one Markdown revision before parsing")
    max_chunks_per_revision: int = Field(default=256, ge=1, le=2000, description="Bound one complete derived index generation")
    max_documents_per_scope: int = Field(default=1000, ge=1, le=5000, description="Bound metadata enumeration for the Harness tree")

    @model_validator(mode="after")
    def explicit_mcp_scope(self):
        if self.enabled and self.mcp_access != "disabled" and self.mcp_binding is None:
            raise ValueError("Enabled knowledge MCP access requires an explicit collection binding.")
        if self.mcp_semantic_profiles:
            if len(set(self.mcp_semantic_profiles)) != len(self.mcp_semantic_profiles) or any(
                not re.fullmatch(r"[a-z][a-z0-9_-]{0,99}", name) for name in self.mcp_semantic_profiles
            ):
                raise ValueError("Semantic MCP search requires distinct named profiles.")
            if self.enabled and (self.mcp_access == "disabled" or self.mcp_binding is None or self.embedding is None):
                raise ValueError("Semantic MCP search requires enabled direct knowledge access and an explicit embedding connection.")
        return self

    def get_rq_schedules(self):
        if not (self.enabled and self.auto_index and self.embedding is not None):
            return []
        from .django_rq import RQScheduleConfig

        return [RQScheduleConfig(
            func="django_cfg.apps.tools.knowledge.tasks.sweep_pending", interval=300,
            queue="default", description="Recover pending document knowledge index jobs",
        )]


__all__ = ["KnowledgeConfig", "KnowledgeBindingConfig", "KnowledgeEmbeddingConfig"]
