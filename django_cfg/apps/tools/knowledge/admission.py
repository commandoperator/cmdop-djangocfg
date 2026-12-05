"""Durable conservative debit before each physical embedding request.

No automatic credit, settlement refund or retry after uncertain dispatch.
The allocation is explicitly provisioned for an approved collection scope,
provider account and the exact reviewed canonical route.
"""

from __future__ import annotations

from uuid import UUID, uuid4

from django.db import connections, router, transaction
from django.utils import timezone

from django_cfg.modules.django_llm.embeddings.admitted import EmbeddingUnavailable, route_fingerprint

from .models import Collection, Document, EmbeddingAllocation, EmbeddingAttempt, Revision
from .services import primary_alias
from .settings import knowledge_config


def embedding_alias() -> str:
    alias = primary_alias()
    if any(router.db_for_write(model) != alias for model in (EmbeddingAllocation, EmbeddingAttempt, EmbeddingAllocation.collections.through)):
        raise EmbeddingUnavailable("embedding_database_unavailable")
    return alias


def connection():
    cfg = knowledge_config()
    return cfg.embedding if cfg.enabled else None


def allocation_query(alias: str, config):
    return EmbeddingAllocation.objects.using(alias).filter(
        pk=config.allocation_id, enabled=True,
        provider_scope=config.provider_scope, route_fingerprint=route_fingerprint(),
        expires_at__gt=timezone.now(),
    ).exclude(approval_ref="")


def allocation_collections(alias: str, config) -> frozenset[UUID]:
    row = allocation_query(alias, config).first()
    if row is None or row.debited_micro_usd >= row.ceiling_micro_usd:
        return frozenset()
    return frozenset(row.collections.using(alias).values_list("pk", flat=True))


def _locked_allocation(alias, config, collection_ids):
    row = allocation_query(alias, config).select_for_update().first()
    if row is None or not collection_ids or not set(collection_ids).issubset(
        row.collections.using(alias).values_list("pk", flat=True)
    ):
        raise EmbeddingUnavailable("embedding_not_admitted")
    return row


def _reserve_locked(alias, allocation, *, operation, batch, revision_id, amount):
    if type(amount) is not int or amount < 1 or amount > allocation.ceiling_micro_usd - allocation.debited_micro_usd:
        raise EmbeddingUnavailable("embedding_budget_exhausted")
    if EmbeddingAttempt.objects.using(alias).filter(operation=operation, batch=batch).exists():
        raise EmbeddingUnavailable("repeat_dispatch")
    allocation.debited_micro_usd += amount
    allocation.save(using=alias, update_fields=["debited_micro_usd"])
    return EmbeddingAttempt.objects.using(alias).create(
        allocation_id=allocation.pk, operation=operation, batch=batch,
        revision_id=revision_id, reserved_micro_usd=amount,
    ).pk


def reserve_index_batch(*, revision_id, document_id, operation, batch, generation, config, amount):
    alias = embedding_alias()
    # Same lock order as publication/hide, then the shared allocation.
    with transaction.atomic(using=alias, durable=True):
        current = knowledge_config()
        if not current.auto_index or current.embedding != config:
            raise EmbeddingUnavailable("embedding_configuration_changed")
        doc = Document.objects.using(alias).select_for_update().filter(pk=document_id, is_public=True).first()
        if doc is None or not Revision.objects.using(alias).filter(
            pk=revision_id, document_id=doc.pk, state=Revision.State.APPROVED,
            index_state=Revision.IndexState.RUNNING, index_operation=operation,
            vector_generation=generation,
        ).exists():
            raise EmbeddingUnavailable("embedding_revision_changed")
        allocation = _locked_allocation(alias, config, {doc.collection_id})
        return _reserve_locked(
            alias, allocation, operation=operation, batch=batch,
            revision_id=revision_id, amount=amount,
        )


def finish_attempt(attempt_id, *, result=None):
    """Record a safe outcome; always retain the full conservative debit."""
    if attempt_id is None:
        return
    alias = embedding_alias()
    EmbeddingAttempt.objects.using(alias).filter(
        pk=attempt_id, state=EmbeddingAttempt.State.DISPATCHED,
    ).update(
        state=EmbeddingAttempt.State.SUCCEEDED if result is not None else EmbeddingAttempt.State.UNKNOWN,
        observed_micro_usd=result.observed_micro_usd if result is not None else None,
        finished_at=timezone.now(),
    )


def prepare_query(question, resolve_access, *, path_prefix=""):
    """Prepare at most one admitted question vector at a trusted ingress.

    The existing allocation explicitly authorizes queries and every current
    collection in the grant. Local-only tools never call this function.
    Missing admission/index or any failure means an honest lexical fallback.
    """
    from django_cfg.modules.django_llm.embeddings import admitted
    from .access import KnowledgeAccess
    from .backend import DatabaseKnowledgeBase
    from .vectors import PreparedQuery, default_embedding_profile

    attempt = None
    try:
        cfg = knowledge_config()
        config = cfg.embedding
        if not cfg.enabled or config is None or type(question) is not str:
            return None
        if not question.strip() or len(question) > 4000 or len(question.encode("utf-8")) > admitted.MAX_INPUT_BYTES:
            return None
        alias = embedding_alias()
        # Never dispatch while the durable debit would be an uncommitted
        # savepoint inside a caller's larger transaction.
        if connections[alias].in_atomic_block:
            return None
        grant = resolve_access()
        if type(grant) is not KnowledgeAccess or not grant.principal.strip() or not grant.read:
            return None
        scope = KnowledgeAccess(grant.principal, read=grant.read)
        profile = default_embedding_profile()

        def eligible():
            now = resolve_access()
            if type(now) is not KnowledgeAccess or now.principal != scope.principal or now.read != scope.read:
                return False
            current = knowledge_config()
            if not current.enabled or current.embedding != config:
                return False
            # A caller can narrow scope by path, but cannot purchase a
            # query for a nonexistent, hidden or unadmitted target.
            return DatabaseKnowledgeBase(lambda: scope)._revisions_for_prefix(path_prefix).filter(
                index_state=Revision.IndexState.READY,
                vector_profile=profile.fingerprint,
            ).exists()

        if not eligible():
            return None
        allocation = allocation_query(alias, config).filter(allow_query=True).first()
        amount = admitted.reservation_micro_usd(1)
        if (allocation is None or allocation.ceiling_micro_usd - allocation.debited_micro_usd < amount
            or not scope.read.issubset(allocation.collections.using(alias).values_list("pk", flat=True))):
            return None
        operation = uuid4()

        def admit(amount):
            nonlocal attempt
            with transaction.atomic(using=alias, durable=True):
                if not eligible():
                    raise EmbeddingUnavailable("embedding_scope_changed")
                row = _locked_allocation(alias, config, scope.read)
                if not row.allow_query or amount != admitted.reservation_micro_usd(1):
                    raise EmbeddingUnavailable("embedding_not_admitted")
                attempt = _reserve_locked(
                    alias, row, operation=operation, batch=0,
                    revision_id=None, amount=amount,
                )

        result = admitted._embed_batch(
            api_key=config.api_key.get_secret_value(), texts=[question], admit=admit,
        )
        finish_attempt(attempt, result=result)
        if not eligible():
            return None
        allocation = allocation_query(alias, config).filter(allow_query=True).first()
        if allocation is None or not scope.read.issubset(
            allocation.collections.using(alias).values_list("pk", flat=True)
        ):
            return None
        return PreparedQuery(question, profile, result.vectors[0], scope=scope)
    except Exception:
        # The debit is durable even if the worker/DB/provider outcome becomes
        # ambiguous. Do not log exception payloads, retry or use a global key.
        try:
            finish_attempt(attempt)
        except Exception:
            pass
        return None
