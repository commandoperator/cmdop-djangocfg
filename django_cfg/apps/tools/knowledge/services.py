"""Local document lifecycle. No provider calls, queue, or HTTP layer."""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from django.db import connections, router, transaction
from django.db.models import Exists, Max, OuterRef
from django.utils import timezone

from django_cfg.modules.django_llm.agent.chat.knowledge import chunker, docs
from django_cfg.modules.django_llm.agent.chat.knowledge.base import KbError, KbNotFound

from .access import KnowledgeAccess
from .models import Chunk, Collection, Document, Revision
from .settings import knowledge_config


SLUG = re.compile(r"[A-Za-z0-9_-]+")


class KnowledgeConflict(KbError):
    pass


def primary_alias() -> str:
    cfg = knowledge_config()
    if not cfg.enabled:
        raise KbError("Database knowledge is disabled.")
    alias = router.db_for_write(Document)
    # All four relations share one primary database. Never use a replica for revocation.
    if connections[alias].vendor != "postgresql" or any(
        router.db_for_write(model) != alias for model in (Collection, Revision, Chunk)
    ):
        raise KbError("Database knowledge requires one PostgreSQL write database.")
    return alias


def _document(alias: str, document_id: UUID, grants: frozenset[UUID]) -> Document:
    row = Document.objects.using(alias).select_for_update().filter(
        pk=document_id, collection_id__in=grants,
    ).first()
    if row is None:
        raise KbNotFound("Knowledge document not found.")
    return row


def _source_path(path: str) -> str:
    path = docs.clean_doc_path(path)
    if len(path) > 500 or any(ord(c) < 32 or ord(c) == 127 for c in path):
        raise KbError("Invalid knowledge source path.")
    return path


def _heading(parsed, title: str | None, description: str | None) -> dict[str, str]:
    """The title, and the line that says what the document answers: the ones given, else the document's own (front matter, first heading or
    sentence)."""
    found = {}
    for name, given in (("title", title), ("description", description)):
        if given is None:
            found[name] = getattr(parsed, name)[:500]
        elif type(given) is not str or not given.strip() or len(given) > 500 or not given.isprintable():
            raise KbError(f"A knowledge {name} is one line of plain text, up to 500 characters.")
        else:
            found[name] = given.strip()
    return found


def given_heading(row: Revision) -> dict[str, str]:
    """The title and description somebody gave this revision; empty where it is the text's own, so that an editor does not freeze that one."""
    own = _heading(docs.make_doc(row.document.path, row.markdown), None, None)
    return {name: "" if getattr(row, name) == value else getattr(row, name) for name, value in own.items()}


def create_collection(access: KnowledgeAccess, *, key: str, title: str) -> Collection:
    """A new, empty collection. Never an existing one: a key is no proof that the caller may use it. Part of the caller's transaction."""
    alias = primary_alias()
    if access.create is not True:
        raise KbNotFound("Knowledge collections cannot be created with this access.")
    if type(key) is not str or len(key) > 100 or not SLUG.fullmatch(key):
        raise KbError("A collection key has letters, digits, hyphens and underscores, up to 100.")
    if type(title) is not str or not title.strip() or len(title) > 200 or not title.isprintable():
        raise KbError("A collection title is one line of plain text, up to 200 characters.")
    row, created = Collection.objects.using(alias).get_or_create(key=key, defaults={"title": title.strip()})
    if not created:
        raise KnowledgeConflict("A collection with this key exists already.")
    return row


def create_document(access: KnowledgeAccess, *, collection_id: UUID, path: str, is_public: bool = True) -> Document:
    alias = primary_alias()
    if not Collection.objects.using(alias).filter(pk=collection_id, pk__in=access.author).exists():
        raise KbNotFound("Knowledge collection not found.")
    if type(is_public) is not bool:
        raise KbError("Invalid knowledge visibility.")
    with transaction.atomic(using=alias):
        return Document.objects.using(alias).create(
            collection_id=collection_id, path=_source_path(path), is_public=is_public,
        )


def add_revision(
    access: KnowledgeAccess, *, document_id: UUID, markdown: str, language: str = "", source: str = "",
    title: str | None = None, description: str | None = None,
) -> Revision:
    alias = primary_alias()
    cfg = knowledge_config()
    if not isinstance(markdown, str) or not markdown.strip() or len(markdown.encode("utf-8")) > cfg.max_document_bytes:
        raise KbError("Knowledge revision is empty or exceeds its configured size.")
    if len(language) > 32 or len(source) > 500:
        raise KbError("Knowledge metadata exceeds its configured size.")
    # The document lock serializes numbering and publication, not parsing/network.
    with transaction.atomic(using=alias):
        doc = _document(alias, document_id, access.author)
        parsed = docs.make_doc(doc.path, markdown)
        if not any(line.strip() for line in parsed.lines):
            raise KbError("Knowledge revision contains no readable text.")
        revisions = Revision.objects.using(alias).filter(document_id=doc.pk)
        number = (revisions.aggregate(value=Max("number"))["value"] or 0) + 1
        return Revision.objects.using(alias).create(
            document_id=doc.pk, number=number, markdown=markdown, sha256=parsed.sha,
            **_heading(parsed, title, description),
            aliases=" ".join(parsed.aliases)[:4000], language=language, source=source,
            line_count=len(parsed.lines), token_estimate=parsed.tokens, author=access.principal,
        )


def approve_revision(access: KnowledgeAccess, *, document_id: UUID, revision_id: UUID) -> Revision:
    alias = primary_alias()
    cfg = knowledge_config()
    with transaction.atomic(using=alias):
        doc = _document(alias, document_id, access.review)
        row = Revision.objects.using(alias).filter(pk=revision_id, document_id=doc.pk).first()
        if row is None:
            raise KbNotFound("Knowledge revision not found.")
        if row.state == Revision.State.APPROVED:
            return row
        if row.state != Revision.State.CANDIDATE or Revision.objects.using(alias).filter(
            document_id=doc.pk, number__gt=row.number,
        ).exclude(state=Revision.State.CANDIDATE).exists():
            raise KnowledgeConflict("Only a newer candidate revision can be approved.")
        # Parse through the existing file KB's exact sanitization and span rules.
        parsed = docs.make_doc(doc.path, row.markdown)
        if parsed.sha != row.sha256 or parsed.size > cfg.max_document_bytes:
            raise KnowledgeConflict("Knowledge revision integrity or size check failed.")
        pieces = chunker.chunk(parsed.lines[parsed.body_start - 1:], parsed.body_start)
        if not pieces or len(pieces) > cfg.max_chunks_per_revision:
            raise KbError("Knowledge revision has no indexable body or too many chunks.")
        if any(len(piece.text.encode("utf-8")) > cfg.max_document_bytes for piece in pieces):
            raise KbError("Knowledge chunk exceeds the configured bound.")
        Chunk.objects.using(alias).bulk_create([
            Chunk(
                revision_id=row.pk, ordinal=i, start_line=piece.start, end_line=piece.end,
                heading=" > ".join(piece.crumb), text=piece.text,
                sha256=hashlib.sha256(piece.text.encode("utf-8")).hexdigest(),
            )
            for i, piece in enumerate(pieces)
        ])
        Revision.objects.using(alias).filter(document_id=doc.pk, state=Revision.State.APPROVED).update(
            state=Revision.State.SUPERSEDED, index_state=Revision.IndexState.RETIRED,
            index_operation=None,
        )
        row.state = Revision.State.APPROVED
        row.reviewer = access.principal
        row.reviewed_at = timezone.now()
        row.index_state = Revision.IndexState.PENDING if doc.is_public else Revision.IndexState.HIDDEN
        row.save(using=alias, update_fields=["state", "reviewer", "reviewed_at", "index_state"])
        if doc.is_public:
            _schedule_index(alias, row.pk)
        return row


def pending_candidates(access: KnowledgeAccess, *, collection_id: UUID):
    """The newest revision of each document in a reviewable collection, where it is still a candidate."""
    alias = primary_alias()
    if collection_id not in access.review:
        raise KbNotFound("Knowledge collection not found.")
    newer = Revision.objects.using(alias).filter(document_id=OuterRef("document_id"), number__gt=OuterRef("number"))
    return Revision.objects.using(alias).filter(
        document__collection_id=collection_id, state=Revision.State.CANDIDATE,
    ).exclude(Exists(newer)).select_related("document").order_by("document__path")


@dataclass(frozen=True, slots=True)
class ApprovedDocument:
    """One published document as a reader gets it. ``text`` is the Markdown as it was saved, front matter included."""

    document_id: UUID
    path: str
    revision_id: UUID
    number: int
    title: str
    description: str
    text: str
    language: str
    source: str
    token_estimate: int
    approved_at: datetime
    approved_by: str
    checked_at: datetime
    checked_by: str


def approved_documents(access: KnowledgeAccess, *, collection_id: UUID) -> list[ApprovedDocument]:
    """Every document of a collection that a reader may see, by path, in one query. Meant for a small one that goes whole into a prompt."""
    alias = primary_alias()
    if collection_id not in access.read:
        raise KbNotFound("Knowledge collection not found.")
    cap = knowledge_config().max_documents_per_scope
    rows = list(Revision.objects.using(alias).visible_to({collection_id}).select_related("document").order_by("document__path")[:cap + 1])
    if len(rows) > cap:
        raise KbError("Knowledge scope exceeds its configured document bound.")
    return [
        ApprovedDocument(
            document_id=row.document_id, path=row.document.path, revision_id=row.pk, number=row.number, title=row.title,
            description=row.description, text=row.markdown, language=row.language, source=row.source, token_estimate=row.token_estimate,
            approved_at=row.reviewed_at, approved_by=row.reviewer,
            checked_at=row.checked_at or row.reviewed_at, checked_by=row.checked_by or row.reviewer,
        )
        for row in rows
    ]


def _published(alias: str, access: KnowledgeAccess, document_id: UUID, expected_revision_id: UUID) -> Revision:
    doc = _document(alias, document_id, access.review)
    row = Revision.objects.using(alias).filter(document_id=doc.pk, state=Revision.State.APPROVED).first()
    if row is None:
        raise KbNotFound("Knowledge document has no published revision.")
    if row.pk != expected_revision_id:
        raise KnowledgeConflict("Knowledge document changed since it was opened.")
    return row


_CHECKS = ["checked_by", "checked_at", "checked_before_by", "checked_before_at"]


def confirm_document(access: KnowledgeAccess, *, document_id: UUID, expected_revision_id: UUID) -> Revision:
    """A reviewer has read the published text again and it still holds. No new revision; refused when another one is published by now."""
    alias = primary_alias()
    with transaction.atomic(using=alias):
        row = _published(alias, access, document_id, expected_revision_id)
        row.checked_before_by, row.checked_before_at = row.checked_by, row.checked_at
        row.checked_by, row.checked_at = access.principal, timezone.now()
        row.save(using=alias, update_fields=_CHECKS)
        return row


def undo_confirmation(access: KnowledgeAccess, *, document_id: UUID, expected_revision_id: UUID, expected_checked_at: datetime) -> Revision:
    """Take the last confirmation back: the check before it stands again, or the approval. ``expected_checked_at`` names the confirmation, so
    nobody takes back a later one that they have not seen. One check back is kept, no history."""
    alias = primary_alias()
    with transaction.atomic(using=alias):
        row = _published(alias, access, document_id, expected_revision_id)
        if row.checked_at is None or row.checked_at != expected_checked_at:
            raise KnowledgeConflict("This confirmation is not the last one.")
        row.checked_by, row.checked_at = row.checked_before_by, row.checked_before_at
        row.checked_before_by, row.checked_before_at = "", None
        row.save(using=alias, update_fields=_CHECKS)
        return row


def withdraw_revision(access: KnowledgeAccess, *, document_id: UUID, revision_id: UUID) -> None:
    alias = primary_alias()
    with transaction.atomic(using=alias):
        doc = _document(alias, document_id, access.review)
        row = Revision.objects.using(alias).filter(pk=revision_id, document_id=doc.pk).first()
        if row is None:
            raise KbNotFound("Knowledge revision not found.")
        if row.state == Revision.State.WITHDRAWN:
            return
        if row.state != Revision.State.APPROVED:
            raise KnowledgeConflict("Only the current approved revision can be withdrawn.")
        row.state = Revision.State.WITHDRAWN
        row.withdrawn_by = access.principal
        row.withdrawn_at = timezone.now()
        row.index_state = Revision.IndexState.RETIRED
        row.index_operation = None
        row.save(using=alias, update_fields=["state", "withdrawn_by", "withdrawn_at", "index_state", "index_operation"])


def _schedule_index(alias: str, revision_id: UUID) -> None:
    """Notify only after the enclosing transaction commits; durable state survives a lost nudge."""
    from .signals import notify_index

    transaction.on_commit(lambda: notify_index(revision_id), using=alias)


def set_visibility(access: KnowledgeAccess, *, document_id: UUID, is_public: bool) -> None:
    if type(is_public) is not bool:
        raise KbError("Invalid knowledge visibility.")
    alias = primary_alias()
    with transaction.atomic(using=alias):
        doc = _document(alias, document_id, access.review)
        if doc.is_public == is_public:
            return
        doc.is_public = is_public
        doc.visibility_changed_by = access.principal
        doc.visibility_changed_at = timezone.now()
        doc.save(using=alias, update_fields=["is_public", "visibility_changed_by", "visibility_changed_at"])
        row = Revision.objects.using(alias).filter(document_id=doc.pk, state=Revision.State.APPROVED).first()
        if row is not None:
            # Revoke the running generation claim on every visibility change.
            # Historical vectors may remain stored, but never rank while hidden.
            row.index_state = Revision.IndexState.PENDING if is_public else Revision.IndexState.HIDDEN
            row.index_operation = None
            row.index_started_at = None
            row.save(using=alias, update_fields=["index_state", "index_operation", "index_started_at"])
            if is_public:
                _schedule_index(alias, row.pk)


def save_document(
    access: KnowledgeAccess, *, collection_id: UUID, path: str, markdown: str,
    language: str = "", source: str = "", title: str | None = None, description: str | None = None, publish: bool | None = None,
    is_public: bool | None = None, create_only: bool = False,
    check_latest: bool = False, expected_revision_id: UUID | None = None,
) -> Revision:
    """Create/update a stable document; ordinary save publishes one new revision.

    Explicit review grants are still required for publishing or changing
    visibility. Identical published content is a no-op, so repeat saves do
    not create new indexing work. Omitted visibility preserves existing state.
    ``title`` and ``description`` (one line that says what the document answers): left out, the text's own is taken.
    """
    alias = primary_alias()
    cfg = knowledge_config()
    if publish is None:
        publish = not cfg.require_review
    if type(publish) is not bool or (is_public is not None and type(is_public) is not bool):
        raise KbError("Invalid knowledge save options.")
    if collection_id not in access.author or (publish and collection_id not in access.review):
        raise KbNotFound("Knowledge collection not found.")
    path = _source_path(path)
    with transaction.atomic(using=alias):
        if not Collection.objects.using(alias).filter(pk=collection_id).exists():
            raise KbNotFound("Knowledge collection not found.")
        doc, created = Document.objects.using(alias).select_for_update().get_or_create(
            collection_id=collection_id, path=path,
            defaults={"is_public": True if is_public is None else is_public},
        )
        if create_only and not created:
            raise KnowledgeConflict("Knowledge document already exists.")
        if check_latest:
            latest = Revision.objects.using(alias).filter(document_id=doc.pk).order_by("-number").values_list("pk", flat=True).first()
            if latest != expected_revision_id:
                raise KnowledgeConflict("Knowledge document changed since it was opened.")
        if is_public is not None and doc.is_public != is_public:
            set_visibility(access, document_id=doc.pk, is_public=is_public)
        current = Revision.objects.using(alias).filter(
            document_id=doc.pk, state=Revision.State.APPROVED if publish else Revision.State.CANDIDATE,
        ).order_by("-number").first()
        if (current is not None and (current.markdown, current.language, current.source) == (markdown, language, source)
                and {"title": current.title, "description": current.description} == _heading(docs.make_doc(doc.path, markdown), title, description)):
            return current
        row = add_revision(
            access, document_id=doc.pk, markdown=markdown, language=language, source=source, title=title, description=description,
        )
        return approve_revision(access, document_id=doc.pk, revision_id=row.pk) if publish else row


def request_reindex(access: KnowledgeAccess, *, document_id: UUID, revision_id: UUID) -> None:
    """Explicit operator reindex; never reset an in-flight/unknown debit."""
    alias = primary_alias()
    with transaction.atomic(using=alias):
        doc = _document(alias, document_id, access.review)
        row = Revision.objects.using(alias).filter(
            pk=revision_id, document_id=doc.pk, state=Revision.State.APPROVED,
        ).first()
        if row is None or not doc.is_public:
            raise KbNotFound("Knowledge revision not found.")
        if row.index_state not in (Revision.IndexState.FAILED, Revision.IndexState.READY):
            raise KnowledgeConflict("Only a failed or ready index can be explicitly rebuilt.")
        row.index_state = Revision.IndexState.PENDING
        row.index_operation = None
        row.index_started_at = None
        row.save(using=alias, update_fields=["index_state", "index_operation", "index_started_at"])
        _schedule_index(alias, row.pk)
