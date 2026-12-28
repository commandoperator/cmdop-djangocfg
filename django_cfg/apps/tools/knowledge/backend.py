"""Scoped local implementation of the existing Django LLM KnowledgeBase protocol."""

from __future__ import annotations

import hashlib
from collections.abc import Callable
from uuid import UUID

from django.db.models import Case, IntegerField, Q, Value, When

from django_cfg.modules.django_llm.agent.chat.knowledge import docs, chunker
from django_cfg.modules.django_llm.agent.chat.knowledge.base import Entry, KbError, KbNotFound, Page, StubKnowledgeBase
from django_cfg.modules.django_llm.agent.chat.knowledge.index import Hit
from django_cfg.modules.django_llm.agent.chat.knowledge.text import terms

from .access import KnowledgeAccess
from .models import Chunk, Revision
from .services import primary_alias
from .settings import knowledge_config
from .vectors import PreparedQuery, vector_model


def _ids(path: str, *, full: bool = False) -> list[UUID]:
    try:
        parts = path.split("/")
        if not 1 <= len(parts) <= 3 or (full and len(parts) != 3):
            raise ValueError()
        if len(parts) == 3:
            if not parts[2].endswith(".md"):
                raise ValueError()
            parts[2] = parts[2][:-3]
        ids = [UUID(part) for part in parts]
        if [str(i) for i in ids] != parts:
            raise ValueError()
        return ids
    except (TypeError, AttributeError, ValueError):
        raise KbNotFound("Knowledge document not found.") from None


class DatabaseKnowledgeBase:
    """One turn's backend; access resolver is server-owned and called on every read.

    An optional already-prepared vector is used only for the exact query it
    represents. Search never performs inference. No permission or content
    snapshot is cached; draft, old and withdrawn revisions are absent.
    """

    def __init__(self, access: Callable[[], KnowledgeAccess], *, prepared: PreparedQuery | None = None):
        self._access = access
        self._prepared = prepared
        self.last_search_used_vector = False

    def for_question(self, question: str | None) -> "DatabaseKnowledgeBase":
        """Prepare the current question at ingress, never from a search tool."""
        from .admission import prepare_query

        if self._prepared is not None and self._prepared.query == question:
            return self
        prepared = prepare_query(question, self._access) if question is not None else None
        return DatabaseKnowledgeBase(self._access, prepared=prepared)

    @property
    def prepared_question(self) -> str | None:
        return self._prepared.query if self._prepared is not None else None

    def _vector_is_current(self, prepared: PreparedQuery | None) -> bool:
        if prepared is None:
            return False
        if prepared.scope is None:
            return True  # explicit trusted precomputed/synthetic vector
        grant = self._access()
        return (
            type(grant) is KnowledgeAccess and grant.principal == prepared.scope.principal
            and grant.read == prepared.scope.read
        )

    def _revisions(self):
        grant = self._access()
        if type(grant) is not KnowledgeAccess:
            raise KbError("Knowledge access unavailable.")
        return Revision.objects.using(primary_alias()).visible_to(grant.read)

    def entries(self) -> list[Entry]:
        cap = knowledge_config().max_documents_per_scope
        rows = list(self._revisions().select_related("document").defer("markdown").order_by("pk")[:cap + 1])
        if len(rows) > cap:
            raise KbError("Knowledge scope exceeds its configured document bound.")
        current = set(self._revisions().filter(pk__in=[row.pk for row in rows]).values_list("pk", flat=True))
        return sorted([
            Entry(row.citation_path, row.title, row.description, (), row.token_estimate, row.line_count)
            for row in rows if row.pk in current
        ], key=lambda entry: entry.path)

    def version(self) -> str:
        paths = "\n".join(entry.path for entry in self.entries())
        return hashlib.sha256(paths.encode()).hexdigest()[:16]

    def _document(self, path: str) -> Revision:
        collection, document, revision = _ids(path, full=True)
        row = self._revisions().filter(
            document__collection_id=collection, document_id=document, pk=revision,
        ).select_related("document").first()
        if row is None:
            raise KbNotFound("Knowledge document not found.")
        if len(row.markdown.encode("utf-8")) > knowledge_config().max_document_bytes:
            raise KbError("Knowledge revision exceeds its configured bound.")
        return row

    def outline(self, path: str):
        row = self._document(path)
        parsed = docs.make_doc(row.document.path, row.markdown)
        result = chunker.headings(parsed.lines[parsed.body_start - 1:], parsed.body_start)
        if not self._revisions().filter(pk=row.pk).exists():
            raise KbNotFound("Knowledge document not found.")
        return result

    def read(self, path: str, start_line: int = 1, end_line: int | None = None, *, section: str | None = None) -> Page:
        row = self._document(path)
        # Reuse existing line/range/section bounds for this single admitted document.
        result = StubKnowledgeBase({path: row.markdown}).read(path, start_line, end_line, section=section)
        if not self._revisions().filter(pk=row.pk).exists():
            raise KbNotFound("Knowledge document not found.")
        return result

    def _revisions_for_prefix(self, path_prefix: str):
        revisions = self._revisions()
        if path_prefix:
            parts = _ids(path_prefix.rstrip("/"))
            revisions = revisions.filter(document__collection_id=parts[0])
            if len(parts) > 1:
                revisions = revisions.filter(document_id=parts[1])
            if len(parts) > 2:
                revisions = revisions.filter(pk=parts[2])
        return revisions

    def search(self, query: str, *, path_prefix: str = "", limit: int = 8) -> list[Hit]:
        self.last_search_used_vector = False
        if not isinstance(query, str) or len(query) > 4000:
            raise KbError("Knowledge query exceeds its configured bound.")
        limit = max(1, min(15, int(limit)))
        revisions = self._revisions_for_prefix(path_prefix)
        base = Chunk.objects.using(revisions.db).filter(revision__in=revisions)
        words = terms(query)[:12]
        lexical_ids = []
        if words:
            score = Value(0, output_field=IntegerField())
            match = Q()
            for word in words:
                term_match = (
                    Q(text__icontains=word) | Q(heading__icontains=word)
                    | Q(revision__title__icontains=word) | Q(revision__aliases__icontains=word)
                )
                match |= term_match
                score = score + Case(When(term_match, then=Value(1)), default=Value(0), output_field=IntegerField())
            lexical_ids = list(base.filter(match).annotate(score=score).order_by("-score", "pk").values_list("pk", flat=True)[:limit * 6])
        vector_rank = []
        prepared, vectors = self._prepared, vector_model()
        if vectors is not None and prepared is not None and prepared.query == query and self._vector_is_current(prepared):
            from pgvector.django import CosineDistance

            fingerprint = prepared.profile.fingerprint
            vector_rank = list(vectors.objects.using(revisions.db).filter(
                chunk__revision__in=revisions, chunk__revision__index_state=Revision.IndexState.READY,
                chunk__revision__vector_profile=fingerprint, profile=fingerprint,
            ).annotate(distance=CosineDistance("embedding", list(prepared.vector))).order_by("distance", "pk").values_list(
                "pk", "chunk__revision__vector_generation")[:limit * 6])
        # RRF over bounded IDs; resolve again against fresh permissions and current revision before loading any snippets.
        ids = set(lexical_ids) | {pk for pk, _ in vector_rank}
        if not ids:
            return []
        current = self._revisions()
        rows = {
            row.pk: row for row in Chunk.objects.using(current.db).filter(pk__in=ids, revision__in=current)
            .select_related("revision__document").defer("revision__markdown")
        }
        scores = {pk: 1.0 / (60 + rank) for rank, pk in enumerate(lexical_ids, 1) if pk in rows}
        if not self._vector_is_current(prepared):
            vector_rank = []
        same_space = set(vectors.objects.using(current.db).filter(
            pk__in=[pk for pk, _ in vector_rank], profile=prepared.profile.fingerprint,
        ).values_list("pk", flat=True)) if vector_rank else set()
        for rank, (pk, generation) in enumerate(vector_rank, 1):
            row = rows.get(pk)
            # A reindex between ranking and materializing snippets must not
            # make a rank from a retired vector space look current.
            if (row is not None and row.revision.index_state == Revision.IndexState.READY
                and row.revision.vector_generation == generation
                and pk in same_space
                and row.revision.vector_profile == prepared.profile.fingerprint):
                self.last_search_used_vector = True
                scores[pk] = scores.get(pk, 0.0) + 1.0 / (60 + rank)
        hits = []
        per_document: dict[UUID, int] = {}
        for pk in sorted(scores, key=lambda key: (-scores[key], key)):
            row = rows.get(pk)
            if row is None:
                continue
            revision = row.revision
            if per_document.get(revision.document_id, 0) >= 2:
                continue
            per_document[revision.document_id] = per_document.get(revision.document_id, 0) + 1
            lines = row.text.splitlines() or [""]
            i = max(range(len(lines)), key=lambda i: sum(word in lines[i].lower() for word in words))
            snippet = " ".join(lines[i].split())[:160]
            hits.append(Hit(revision.citation_path, row.start_line, row.end_line, row.heading, snippet, min(row.start_line + i, row.end_line), revision.title))
            if len(hits) == limit:
                break
        if not hits:
            self.last_search_used_vector = False
            return []
        final = self._revisions()
        visible = set(final.filter(pk__in=[_ids(hit.path, full=True)[2] for hit in hits]).values_list("pk", flat=True))
        result = [hit for hit in hits if _ids(hit.path, full=True)[2] in visible]
        if not result:
            self.last_search_used_vector = False
        return result
