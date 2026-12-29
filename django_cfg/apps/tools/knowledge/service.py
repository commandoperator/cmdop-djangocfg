"""The small public, server-side integration surface for database knowledge.

One service per authenticated operation/turn. Hosts provide current grants,
never a browser-supplied collection list. The service performs local reads
and lifecycle transitions; it is not an embedding provider or a second agent.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Any
from datetime import datetime
from uuid import UUID

from django_cfg.modules.django_llm.agent.chat.knowledge import Caps, Knowledge, KbSession
from django_cfg.modules.django_llm.agent.chat.knowledge.base import KbError

from django_cfg.models.django.knowledge import KnowledgeBindingConfig

from .access import KnowledgeAccess, group_access
from .backend import DatabaseKnowledgeBase
from .services import (
    ApprovedDocument, add_revision, approve_revision, approved_documents, confirm_document, create_collection, create_document, pending_candidates, request_reindex, save_document, set_visibility,
    undo_confirmation, withdraw_revision,
)
from .vectors import PreparedQuery


#: Most revisions one bulk approval publishes: each public one is a paid indexing job.
MAX_BULK_APPROVE = 50


@dataclass(frozen=True)
class BulkApproval:
    """Revision ids: published now, and left alone (already handled, superseded by a newer draft, or refused)."""

    approved: tuple[UUID, ...]
    skipped: tuple[UUID, ...]


class KnowledgeService:
    """Use the same scoped domain operations from a host, operator or Harness.

    The resolver is trusted server code and is invoked again for each read or
    mutation. An empty grant denies everything; staff is not an implicit grant.
    A service with a prepared query is per turn, never a process-wide singleton.
    """

    def __init__(self, access: Callable[[], KnowledgeAccess], *, prepared: PreparedQuery | None = None):
        self._access = access
        self._prepared = prepared

    @classmethod
    def for_django_user(cls, user_id, binding: KnowledgeBindingConfig) -> "KnowledgeService":
        """Server-side operator integration with native Django permissions.

        This does not authenticate user_id or authorize an admin route. Pass
        only a current, authenticated actor's identity from trusted host code.
        Chat's database_knowledge(binding) deliberately remains read-only.
        """
        return cls(lambda: group_access(user_id, binding, editing=True))

    def _grant(self) -> KnowledgeAccess:
        grant = self._access()
        if type(grant) is not KnowledgeAccess:
            raise KbError("Knowledge access unavailable.")
        return grant

    def create_collection(self, *, key: str, title: str):
        """A new collection, for an access with ``create=True``; ``KnowledgeConflict`` when the key is taken. Its id is not in any grant yet."""
        return create_collection(self._grant(), key=key, title=title)

    def create_document(self, *, collection_id: UUID, path: str, is_public: bool = True):
        return create_document(self._grant(), collection_id=collection_id, path=path, is_public=is_public)

    def save_document(
        self, *, collection_id: UUID, path: str, markdown: str, language: str = "",
        source: str = "", title: str | None = None, description: str | None = None, publish: bool | None = None, is_public: bool | None = None,
        create_only: bool = False, check_latest: bool = False, expected_revision_id: UUID | None = None,
    ):
        return save_document(
            self._grant(), collection_id=collection_id, path=path, markdown=markdown,
            language=language, source=source, title=title, description=description, publish=publish, is_public=is_public,
            create_only=create_only, check_latest=check_latest, expected_revision_id=expected_revision_id,
        )

    def import_documents(self, *, collection_id: UUID, documents: dict[str, str],
                         language: str = "", publish: bool = False):
        """Create a bounded batch from explicit Markdown values, atomically.

        Default is candidate-only, never reads filesystem paths or overwrites
        a document. Callers deliberately opt in to publication and need the
        same author/publisher permissions as ordinary Save.
        """
        from django.db import transaction
        from .services import primary_alias

        if type(documents) is not dict or not 1 <= len(documents) <= 50 or type(publish) is not bool:
            raise KbError("Knowledge import requires 1 to 50 explicit documents.")
        if any(type(path) is not str or type(text) is not str for path, text in documents.items()):
            raise KbError("Invalid knowledge import.")
        if sum(len(text.encode("utf-8")) for text in documents.values()) > 2_000_000:
            raise KbError("Knowledge import exceeds its batch size.")
        with transaction.atomic(using=primary_alias()):
            grant = self._grant()
            rows = []
            for path, text in documents.items():
                if self._grant() != grant:
                    raise KbError("Knowledge import access changed.")
                rows.append(save_document(grant, collection_id=collection_id, path=path,
                            markdown=text, language=language, publish=publish, create_only=True))
            if self._grant() != grant:
                raise KbError("Knowledge import access changed.")
            return rows

    def set_visibility(self, *, document_id: UUID, is_public: bool) -> None:
        set_visibility(self._grant(), document_id=document_id, is_public=is_public)

    def add_revision(
        self, *, document_id: UUID, markdown: str, language: str = "", source: str = "",
        title: str | None = None, description: str | None = None,
    ):
        return add_revision(
            self._grant(), document_id=document_id, markdown=markdown, language=language, source=source, title=title,
            description=description,
        )

    def approved_documents(self, collection_id: UUID) -> list[ApprovedDocument]:
        """Every published document of a collection with its text, by path, in one query."""
        return approved_documents(self._grant(), collection_id=collection_id)

    def confirm_document(self, *, document_id: UUID, expected_revision_id: UUID):
        """Stamp who read the published text again and when. The reviewer's right: an author cannot vouch for their own words."""
        return confirm_document(self._grant(), document_id=document_id, expected_revision_id=expected_revision_id)

    def undo_confirmation(self, *, document_id: UUID, expected_revision_id: UUID, expected_checked_at: datetime):
        """Take back the confirmation of that moment (``checked_at`` of what ``confirm_document`` returned): the check before it stands again."""
        return undo_confirmation(
            self._grant(), document_id=document_id, expected_revision_id=expected_revision_id, expected_checked_at=expected_checked_at,
        )

    def approve(self, *, document_id: UUID, revision_id: UUID):
        return approve_revision(self._grant(), document_id=document_id, revision_id=revision_id)

    def pending_candidates(self, *, collection_id: UUID):
        """Candidates a reviewer can publish now: the newest revision of each document, ordered by path."""
        return pending_candidates(self._grant(), collection_id=collection_id)

    def approve_candidates(self, *, collection_id: UUID, revision_ids: Sequence[UUID]) -> BulkApproval:
        """Publish the listed candidates of one collection, up to ``MAX_BULK_APPROVE``.

        Pass the ids the reviewer saw: a draft added since is not published in their place. Each revision has its
        own transaction and a fresh grant, so one refusal does not undo the others.
        """
        ids = tuple(dict.fromkeys(revision_ids))
        if not 1 <= len(ids) <= MAX_BULK_APPROVE or any(type(pk) is not UUID for pk in ids):
            raise KbError(f"Bulk approval requires 1 to {MAX_BULK_APPROVE} revisions.")
        documents = dict(self.pending_candidates(collection_id=collection_id).filter(pk__in=ids)
                         .values_list("pk", "document_id"))
        approved = []
        for pk in ids:
            if pk not in documents:
                continue
            try:
                self.approve(document_id=documents[pk], revision_id=pk)
            except KbError:
                continue
            approved.append(pk)
        return BulkApproval(tuple(approved), tuple(pk for pk in ids if pk not in approved))

    def withdraw(self, *, document_id: UUID, revision_id: UUID) -> None:
        withdraw_revision(self._grant(), document_id=document_id, revision_id=revision_id)

    def request_reindex(self, *, document_id: UUID, revision_id: UUID) -> None:
        request_reindex(self._grant(), document_id=document_id, revision_id=revision_id)

    def backend(self) -> DatabaseKnowledgeBase:
        return DatabaseKnowledgeBase(self._grant, prepared=self._prepared)

    def search(self, query: str, *, path_prefix: str = "", limit: int = 8):
        return self.backend().search(query, path_prefix=path_prefix, limit=limit)

    def outline(self, path: str):
        return self.backend().outline(path)

    def read(self, path: str, start_line: int = 1, end_line: int | None = None, *, section: str | None = None):
        return self.backend().read(path, start_line, end_line, section=section)

    def as_knowledge(self, *, language: str | None = None, caps: Caps | None = None) -> Knowledge:
        """Use the existing four Harness tools, with exact revision/span evidence."""
        return Knowledge(
            source=self.backend(), language=language, caps=caps or Caps(),
            precise_citations=True,
            original_query=self._prepared.query if self._prepared is not None else None,
        )

    def session(self, *, language: str = "English", caps: Caps | None = None) -> KbSession:
        """Local tool session for a server-owned workflow; no model run is started."""
        return KbSession(
            self.backend(), caps or Caps(), language=language,
            precise_citations=True,
            original_query=self._prepared.query if self._prepared is not None else None,
        )



@dataclass(frozen=True)
class NativeGroupKnowledgeBinding:
    """Concrete framework-owned native group binding, not a host callback.

    Snapshot the declarative mapping as immutable values. Paid admission
    admits only this exact type, default bounded tools and no custom
    prepared-query or access callbacks. Current user/group access is still
    resolved on the primary for every operation.
    """

    groups: tuple[tuple[str, tuple[str, ...]], ...]
    common: tuple[str, ...]
    language: str | None = None
    caps: Caps = Caps()

    def __post_init__(self):
        if (type(self.groups) is not tuple or type(self.common) is not tuple
            or any(type(pair) is not tuple or len(pair) != 2
                   or type(pair[0]) is not str or type(pair[1]) is not tuple
                   or any(type(key) is not str for key in pair[1])
                   for pair in self.groups)
            or any(type(key) is not str for key in self.common)
            or len({name for name, _ in self.groups}) != len(self.groups)
            or (self.language is not None and type(self.language) is not str)
            or type(self.caps) is not Caps):
            raise ValueError("Invalid native knowledge binding.")
        self._config()

    def _config(self):
        return KnowledgeBindingConfig(group_collections=dict(self.groups),
                                      authenticated_collections=self.common)

    def __call__(self, deps: Any) -> Knowledge:
        user_id = getattr(deps, "user_id", None)
        binding = self._config()
        return KnowledgeService(lambda: group_access(user_id, binding)).as_knowledge(
            language=self.language, caps=self.caps,
        )

def database_knowledge(
    resolve_access: Callable[[Any], KnowledgeAccess] | KnowledgeBindingConfig,
    *, language: str | None = None, caps: Caps | None = None,
    prepared_for: Callable[[Any], PreparedQuery | None] | None = None,
) -> Callable[[Any], Knowledge]:
    """One-line custom ChatKind binding. Resolution happens with server-built deps.

    Prepared vectors, if supplied, must have been obtained by a separately
    admitted operation. This helper does not embed or grant paid admission.
    """
    if isinstance(resolve_access, KnowledgeBindingConfig):
        binding = resolve_access
        if binding.access_resolver:
            from django.utils.module_loading import import_string

            resolve_access = import_string(binding.access_resolver)
        elif prepared_for is None:
            return NativeGroupKnowledgeBinding(
                tuple((name, tuple(keys)) for name, keys in binding.group_collections.items()),
                tuple(binding.authenticated_collections), language, caps or Caps(),
            )
        else:
            def resolve_access(deps):
                return group_access(getattr(deps, "user_id", None), binding)
    if not callable(resolve_access):
        raise TypeError("Knowledge requires a trusted access resolver.")
    if prepared_for is not None and not callable(prepared_for):
        raise TypeError("Knowledge prepared query resolver must be callable.")

    def bind(deps: Any) -> Knowledge:
        prepared = prepared_for(deps) if prepared_for is not None else None
        return KnowledgeService(lambda: resolve_access(deps), prepared=prepared).as_knowledge(
            language=language, caps=caps,
        )

    return bind


__all__ = ["ApprovedDocument", "KnowledgeAccess", "KnowledgeService", "database_knowledge"]
