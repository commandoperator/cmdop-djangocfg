"""Canonical Markdown history and its rebuildable local search projection."""

import uuid

from django.db import models
from pgvector.django import VectorField

from django_cfg.modules.django_llm.catalog.tasks import EMBEDDING_DIMENSIONS


class Collection(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    key = models.SlugField(max_length=100, unique=True)
    title = models.CharField(max_length=200)

    def __str__(self):
        return self.key

    class Meta:
        db_table = "cfg_knowledge_collection"


class DocumentQuerySet(models.QuerySet):
    def visible_to(self, collections):
        """Public to the agent, within the explicitly granted collections."""
        return self.filter(collection_id__in=collections, is_public=True)


class Document(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    collection = models.ForeignKey(Collection, related_name="documents", on_delete=models.PROTECT)
    path = models.CharField(max_length=500)
    is_public = models.BooleanField(
        default=True, db_default=True,
        help_text="Available to agents with collection access. Does not grant internet or anonymous access.",
    )
    visibility_changed_by = models.CharField(max_length=128, blank=True)
    visibility_changed_at = models.DateTimeField(null=True, blank=True)
    objects = DocumentQuerySet.as_manager()

    class Meta:
        db_table = "cfg_knowledge_document"
        constraints = [
            models.UniqueConstraint(fields=["collection", "path"], name="cfg_kb_doc_path_unique"),
        ]


class RevisionQuerySet(models.QuerySet):
    def visible_to(self, collections):
        return self.filter(
            state="approved", document__collection_id__in=collections,
            document__is_public=True,
        )


class Revision(models.Model):
    class State(models.TextChoices):
        CANDIDATE = "candidate", "Candidate"
        APPROVED = "approved", "Approved current"
        SUPERSEDED = "superseded", "Superseded"
        WITHDRAWN = "withdrawn", "Withdrawn"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    document = models.ForeignKey(Document, related_name="revisions", on_delete=models.PROTECT)
    number = models.PositiveIntegerField()
    state = models.CharField(max_length=12, choices=State.choices, default=State.CANDIDATE)
    markdown = models.TextField()
    sha256 = models.CharField(max_length=64)
    title = models.CharField(max_length=500)
    description = models.CharField(max_length=500, blank=True)
    aliases = models.TextField(blank=True)
    language = models.CharField(max_length=32, blank=True)
    source = models.CharField(max_length=500, blank=True)
    line_count = models.PositiveIntegerField()
    token_estimate = models.PositiveIntegerField()
    author = models.CharField(max_length=128)
    reviewer = models.CharField(max_length=128, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)
    withdrawn_by = models.CharField(max_length=128, blank=True)
    withdrawn_at = models.DateTimeField(null=True, blank=True)
    vector_profile = models.CharField(max_length=64, blank=True)
    vector_generation = models.PositiveIntegerField(default=0)

    class IndexState(models.TextChoices):
        PENDING = "pending", "Pending"
        RUNNING = "running", "Indexing"
        READY = "ready", "Indexed"
        FAILED = "failed", "Index failed"
        HIDDEN = "hidden", "Excluded"
        RETIRED = "retired", "Retired"

    index_state = models.CharField(
        max_length=12, choices=IndexState.choices, default=IndexState.HIDDEN, db_default=IndexState.HIDDEN,
    )
    index_operation = models.UUIDField(null=True, blank=True, editable=False)
    index_started_at = models.DateTimeField(null=True, blank=True, editable=False)
    objects = RevisionQuerySet.as_manager()

    @property
    def citation_path(self) -> str:
        return f"{self.document.collection_id}/{self.document_id}/{self.pk}.md"

    class Meta:
        db_table = "cfg_knowledge_revision"
        permissions = [
            ("publish_revision", "Can publish or withdraw knowledge revisions and change visibility"),
            ("access_mcp_knowledge", "Can access admitted knowledge documents through MCP"),
        ]
        indexes = [models.Index(fields=["state", "index_state", "reviewed_at"], name="cfg_kb_pending_idx")]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(index_state__in=["pending", "running", "ready", "failed", "hidden", "retired"]),
                name="cfg_kb_index_state",
            ),
            models.UniqueConstraint(fields=["document", "number"], name="cfg_kb_revision_number_unique"),
            models.UniqueConstraint(
                fields=["document"], condition=models.Q(state="approved"), name="cfg_kb_one_approved"
            ),
            models.CheckConstraint(condition=models.Q(number__gte=1), name="cfg_kb_revision_positive"),
            models.CheckConstraint(
                condition=models.Q(state__in=["candidate", "approved", "superseded", "withdrawn"]),
                name="cfg_kb_revision_state",
            ),
        ]


class Chunk(models.Model):
    revision = models.ForeignKey(Revision, related_name="chunks", on_delete=models.PROTECT)
    ordinal = models.PositiveIntegerField()
    start_line = models.PositiveIntegerField()
    end_line = models.PositiveIntegerField()
    heading = models.TextField(blank=True)
    text = models.TextField()
    sha256 = models.CharField(max_length=64)
    embedding = VectorField(dimensions=EMBEDDING_DIMENSIONS, null=True, blank=True)
    profile = models.CharField(max_length=64, blank=True)

    class Meta:
        db_table = "cfg_knowledge_chunk"
        constraints = [
            models.UniqueConstraint(fields=["revision", "ordinal"], name="cfg_kb_chunk_ordinal_unique"),
            models.CheckConstraint(
                condition=models.Q(start_line__gte=1, end_line__gte=models.F("start_line")),
                name="cfg_kb_chunk_span",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(embedding__isnull=True, profile="")
                    | (models.Q(embedding__isnull=False) & ~models.Q(profile=""))
                ),
                name="cfg_kb_chunk_vector_profile",
            ),
        ]


class EmbeddingAllocation(models.Model):
    """Explicit finite provider approval, never automatically created or refilled."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    provider_scope = models.CharField(max_length=128)
    route_fingerprint = models.CharField(max_length=64)
    approval_ref = models.CharField(max_length=300, help_text="Reviewed provider/account, privacy and billing ceiling evidence")
    collections = models.ManyToManyField(Collection, related_name="embedding_allocations")
    ceiling_micro_usd = models.PositiveBigIntegerField()
    debited_micro_usd = models.PositiveBigIntegerField(default=0, editable=False)
    enabled = models.BooleanField(default=False)
    expires_at = models.DateTimeField()
    allow_query = models.BooleanField(default=False)

    class Meta:
        db_table = "cfg_knowledge_embedding_allocation"
        constraints = [
            models.CheckConstraint(condition=models.Q(debited_micro_usd__lte=models.F("ceiling_micro_usd")), name="cfg_kb_embed_budget"),
            models.CheckConstraint(condition=~models.Q(provider_scope="") & ~models.Q(route_fingerprint="") & ~models.Q(approval_ref=""), name="cfg_kb_embed_approval"),
        ]


class EmbeddingAttempt(models.Model):
    """One conservative physical request debit; contains no key or content."""

    class State(models.TextChoices):
        DISPATCHED = "dispatched", "Dispatch admitted"
        SUCCEEDED = "succeeded", "Response verified"
        UNKNOWN = "unknown", "Outcome unknown or rejected"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    allocation = models.ForeignKey(EmbeddingAllocation, on_delete=models.PROTECT, related_name="attempts")
    operation = models.UUIDField()
    batch = models.PositiveIntegerField()
    revision = models.ForeignKey(Revision, null=True, blank=True, on_delete=models.PROTECT, related_name="embedding_attempts")
    reserved_micro_usd = models.PositiveBigIntegerField()
    observed_micro_usd = models.PositiveBigIntegerField(null=True, blank=True)
    state = models.CharField(max_length=12, choices=State.choices, default=State.DISPATCHED)
    created_at = models.DateTimeField(auto_now_add=True)
    finished_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "cfg_knowledge_embedding_attempt"
        constraints = [
            models.UniqueConstraint(fields=["operation", "batch"], name="cfg_kb_embed_attempt_once"),
            models.CheckConstraint(condition=models.Q(reserved_micro_usd__gt=0), name="cfg_kb_embed_debit_positive"),
            models.CheckConstraint(condition=models.Q(observed_micro_usd__isnull=True) | models.Q(observed_micro_usd__lte=models.F("reserved_micro_usd")), name="cfg_kb_embed_observed_bound"),
            models.CheckConstraint(condition=models.Q(state__in=["dispatched", "succeeded", "unknown"]), name="cfg_kb_embed_attempt_state"),
        ]
