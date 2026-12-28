from django.db import models
from pgvector.django import VectorField

from django_cfg.modules.django_llm.catalog.tasks import EMBEDDING_DIMENSIONS


class ChunkVector(models.Model):
    """The vector of one chunk. A row exists only for a complete, published generation."""

    chunk = models.OneToOneField("cfg_knowledge.Chunk", primary_key=True, related_name="vector", on_delete=models.CASCADE)
    embedding = VectorField(dimensions=EMBEDDING_DIMENSIONS)
    profile = models.CharField(max_length=64)

    class Meta:
        db_table = "cfg_knowledge_chunk_vector"
        constraints = [
            models.CheckConstraint(condition=~models.Q(profile=""), name="cfg_kb_vector_has_profile"),
        ]
