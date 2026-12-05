"""Existing RQ worker and recovery sweep for public, approved knowledge.

One durable claim per revision, sequential bounded SDK batches, no per-save
provider call. Queue entries contain only the revision ID.
"""

from __future__ import annotations

import logging
import time
from datetime import timedelta
from uuid import UUID, uuid4

from django.db import transaction
from django.utils import timezone

from django_cfg.modules.django_llm.embeddings import admitted

from .access import KnowledgeAccess
from .admission import allocation_collections, embedding_alias, finish_attempt, reserve_index_batch
from .models import Chunk, Document, Revision
from .settings import knowledge_config
from .vectors import IndexedChunk, _publish_local_generation, default_embedding_profile

log = logging.getLogger(__name__)
JOB_TIMEOUT = 600
MAX_REVISION_CHUNKS = 256
SWEEP_LIMIT = 8


def _configuration():
    cfg = knowledge_config()
    return cfg.embedding if cfg.enabled and cfg.auto_index else None


def _profile():
    return default_embedding_profile()


def enqueue_index(revision_id):
    """Commit hook: best-effort nudge; periodic sweep recovers missed work."""
    if _configuration() is None:
        return False
    try:
        import django_rq

        # A finished/failed job with this ID expires. The durable row is
        # authoritative, and the worker CAS rejects duplicate dispatch.
        django_rq.get_queue("default").enqueue_call(
            index_revision, args=(str(revision_id),), job_id=f"kb-index-{revision_id}",
            timeout=JOB_TIMEOUT, result_ttl=60, failure_ttl=60,
            unique=True, retry=None,
        )
        return True
    except Exception as exc:
        if type(exc).__name__ != "DuplicateJobError":
            log.warning("Knowledge queue unavailable; pending work retained.")
        return False


def _claim(alias, revision_id, config):
    with transaction.atomic(using=alias):
        document_id = Revision.objects.using(alias).filter(pk=revision_id).values_list("document_id", flat=True).first()
        if document_id is None:
            return None
        doc = Document.objects.using(alias).select_for_update().filter(pk=document_id, is_public=True).first()
        if doc is None or doc.collection_id not in allocation_collections(alias, config):
            return None
        row = Revision.objects.using(alias).filter(
            pk=revision_id, document_id=doc.pk, state=Revision.State.APPROVED,
            index_state=Revision.IndexState.PENDING,
        ).first()
        if row is None:
            return None
        operation = uuid4()
        row.index_state = Revision.IndexState.RUNNING
        row.index_operation = operation
        row.index_started_at = timezone.now()
        row.save(using=alias, update_fields=["index_state", "index_operation", "index_started_at"])
        return doc.pk, doc.collection_id, row.vector_generation, operation


def _fail(alias, revision_id, operation):
    Revision.objects.using(alias).filter(
        pk=revision_id, state=Revision.State.APPROVED,
        index_state=Revision.IndexState.RUNNING, index_operation=operation,
    ).update(index_state=Revision.IndexState.FAILED, index_operation=None, index_started_at=None)


def index_revision(revision_id: str):
    """Run an admitted current revision; never retry a partial/unknown attempt."""
    config = _configuration()
    if config is None:
        return {"status": "disabled"}
    try:
        revision_id = UUID(str(revision_id))
        alias = embedding_alias()
        claimed = _claim(alias, revision_id, config)
    except Exception:
        log.warning("Knowledge index claim unavailable.")
        return {"status": "blocked"}
    if claimed is None:
        return {"status": "not_pending_or_admitted"}
    document_id, collection_id, generation, operation = claimed
    try:
        chunks = list(Chunk.objects.using(alias).filter(revision_id=revision_id)
                      .order_by("ordinal").values_list("ordinal", "sha256", "text")[:MAX_REVISION_CHUNKS + 1])
        if not chunks or len(chunks) > MAX_REVISION_CHUNKS:
            raise admitted.EmbeddingUnavailable("revision_batch_bound")
        # Validate the complete local input before paying for the first batch.
        if any(not text.strip() or len(text.encode("utf-8")) > admitted.MAX_INPUT_BYTES for _, _, text in chunks):
            raise admitted.EmbeddingUnavailable("invalid_input")
        result_chunks = []
        started = time.monotonic()
        for batch, pos in enumerate(range(0, len(chunks), admitted.MAX_ITEMS)):
            if time.monotonic() - started > JOB_TIMEOUT - 30:
                raise admitted.EmbeddingUnavailable("revision_deadline")
            parts = chunks[pos:pos + admitted.MAX_ITEMS]
            attempt = None

            def admit(amount):
                nonlocal attempt
                attempt = reserve_index_batch(
                    revision_id=revision_id, document_id=document_id, operation=operation,
                    batch=batch, generation=generation, config=config, amount=amount,
                )

            try:
                result = admitted._embed_batch(
                    api_key=config.api_key.get_secret_value(),
                    texts=[text for _, _, text in parts], admit=admit,
                )
            except Exception:
                finish_attempt(attempt)
                raise
            finish_attempt(attempt, result=result)
            result_chunks.extend(
                IndexedChunk(ordinal, sha256, vector)
                for (ordinal, sha256, _), vector in zip(parts, result.vectors, strict=True)
            )
        # Recheck configuration, allocation and operation in the publish
        # transaction. Old/hidden/withdrawn results cannot resurrect.
        _publish_local_generation(
            KnowledgeAccess("knowledge-index-worker", review=frozenset({collection_id})),
            document_id=document_id, revision_id=revision_id, profile=_profile(),
            chunks=result_chunks, expected_generation=generation,
            expected_operation=operation, embedding_config=config,
        )
        return {"status": "ready", "chunks": len(result_chunks)}
    except Exception:
        _fail(alias, revision_id, operation)
        log.warning("Knowledge index did not complete; no partial generation published.")
        return {"status": "failed"}


def sweep_pending():
    """One existing native rqcron schedule. Requeue pending rows only.

    A crashed running job is not automatically retried: it may have paid
    for requests. Its bounded debit remains and an operator can inspect it.
    """
    config = _configuration()
    if config is None:
        return {"queued": 0, "stale": 0}
    try:
        alias = embedding_alias()
        stale = Revision.objects.using(alias).filter(
            state=Revision.State.APPROVED, index_state=Revision.IndexState.RUNNING,
            index_started_at__lt=timezone.now() - timedelta(seconds=JOB_TIMEOUT + 60),
        ).update(index_state=Revision.IndexState.FAILED, index_operation=None, index_started_at=None)
        ids = list(Revision.objects.using(alias).visible_to(allocation_collections(alias, config))
                   .filter(index_state=Revision.IndexState.PENDING)
                   .order_by("reviewed_at", "pk").values_list("pk", flat=True)[:SWEEP_LIMIT])
        return {"queued": sum(bool(enqueue_index(pk)) for pk in ids), "stale": stale}
    except Exception:
        log.warning("Knowledge index sweep unavailable.")
        return {"queued": 0, "stale": 0}
