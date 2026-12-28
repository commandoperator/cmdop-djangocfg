"""Local vector mechanics for the future admitted embedding adapter.

No provider callback or public ingest API. These operations run only on local,
validated vectors supplied by trusted framework code. This source slice is
not authorization to generate or publish real embeddings.
"""

from __future__ import annotations

import hashlib
import json
import math
from dataclasses import dataclass
from collections.abc import Sequence
from uuid import UUID

from django.apps import apps
from django.db import router, transaction

from django_cfg.modules.django_llm.agent.chat.knowledge.base import KbError, KbNotFound
from django_cfg.modules.django_llm.catalog.tasks import EMBEDDING_DIMENSIONS

from .access import KnowledgeAccess
from .models import Chunk, Revision
from .services import _document, KnowledgeConflict, primary_alias
from .settings import knowledge_config


def vector_model():
    """``ChunkVector``, or ``None`` in a project without search by meaning: it has no such table, and maybe no pgvector."""
    if not apps.is_installed("django_cfg.apps.tools.knowledge.semantic"):
        return None
    from .semantic.models import ChunkVector

    return ChunkVector


@dataclass(frozen=True)
class EmbeddingProfile:
    """Exact identity of one vector space; dimensions alone are insufficient."""

    provider: str
    model: str
    preprocessing: str

    def __post_init__(self):
        if any(not isinstance(v, str) or not v.strip() or len(v) > 200 for v in (self.provider, self.model, self.preprocessing)):
            raise ValueError("Embedding profile must pin provider, model and preprocessing.")

    @property
    def fingerprint(self) -> str:
        raw = json.dumps([self.provider, self.model, EMBEDDING_DIMENSIONS, self.preprocessing], ensure_ascii=True)
        return hashlib.sha256(raw.encode()).hexdigest()


def validated_vector(value: Sequence[float]) -> tuple[float, ...]:
    if len(value) != EMBEDDING_DIMENSIONS or any(type(x) not in (float, int) for x in value):
        raise KbError("Invalid embedding shape.")
    vector = tuple(float(x) for x in value)
    if any(not math.isfinite(x) or abs(x) > 1e6 for x in vector) or not any(abs(x) >= 1e-30 for x in vector):
        raise KbError("Invalid embedding values.")
    return vector


def default_embedding_profile() -> EmbeddingProfile:
    """Index and query always use the same centrally selected vector space."""
    from django_cfg.modules.django_llm.embeddings import admitted

    return EmbeddingProfile(
        "openrouter/" + admitted.ENDPOINT, admitted.MODEL, admitted.PREPROCESSING,
    )


@dataclass(frozen=True)
class PreparedQuery:
    """An already-qualified query vector, bound to the exact original question."""

    query: str
    profile: EmbeddingProfile
    vector: tuple[float, ...]
    scope: KnowledgeAccess | None = None

    def __post_init__(self):
        if not isinstance(self.query, str) or not self.query.strip() or len(self.query) > 4000:
            raise ValueError("Invalid prepared query.")
        object.__setattr__(self, "vector", validated_vector(self.vector))


@dataclass(frozen=True)
class IndexedChunk:
    ordinal: int
    sha256: str
    vector: tuple[float, ...]


def _publish_local_generation(
    access: KnowledgeAccess, *, document_id: UUID, revision_id: UUID,
    profile: EmbeddingProfile, chunks: Sequence[IndexedChunk],
    expected_generation: int,
    expected_operation: UUID | None = None,
    embedding_config=None,
) -> None:
    """Atomic complete-generation CAS; K3 owns provider provenance/admission.

    A delayed job cannot replace an intervening generation or resurrect a withdrawn
    revision. Equal profile replacement is a local idempotent projection only.
    """
    cfg = knowledge_config()
    if not chunks or len(chunks) > cfg.max_chunks_per_revision:
        raise KbError("Invalid embedding batch size.")
    mapped = {part.ordinal: (part.sha256, validated_vector(part.vector)) for part in chunks}
    if len(mapped) != len(chunks):
        raise KbError("Duplicate embedding chunk.")
    alias, vectors = primary_alias(), vector_model()
    if vectors is None or router.db_for_write(vectors) != alias:
        raise KbError("Search by meaning is not installed.")
    with transaction.atomic(using=alias):
        doc = _document(alias, document_id, access.review)
        row = Revision.objects.using(alias).filter(pk=revision_id, document_id=doc.pk).first()
        if row is None:
            raise KbNotFound("Knowledge revision not found.")
        if not doc.is_public or row.state != Revision.State.APPROVED or row.vector_generation != expected_generation:
            raise KnowledgeConflict("Knowledge generation is no longer current.")
        if row.index_operation != expected_operation:
            raise KnowledgeConflict("Knowledge index claim is no longer current.")
        if expected_operation is not None:
            from .admission import _locked_allocation

            current = knowledge_config()
            if (row.index_state != Revision.IndexState.RUNNING or not current.auto_index
                or current.embedding is None or current.embedding != embedding_config):
                raise KnowledgeConflict("Knowledge index configuration is no longer current.")
            _locked_allocation(alias, embedding_config, {doc.collection_id})
        actual = list(Chunk.objects.using(alias).filter(revision_id=row.pk))
        if {part.ordinal: part.sha256 for part in actual} != {key: val[0] for key, val in mapped.items()}:
            raise KnowledgeConflict("Embedding generation does not match all approved chunks.")
        vectors.objects.using(alias).bulk_create(
            [vectors(chunk_id=part.pk, embedding=list(mapped[part.ordinal][1]), profile=profile.fingerprint) for part in actual],
            update_conflicts=True, unique_fields=["chunk"], update_fields=["embedding", "profile"],
        )
        row.vector_profile = profile.fingerprint
        row.vector_generation += 1
        row.index_state = Revision.IndexState.READY
        row.index_operation = None
        row.index_started_at = None
        row.save(using=alias, update_fields=["vector_profile", "vector_generation", "index_state", "index_operation", "index_started_at"])
