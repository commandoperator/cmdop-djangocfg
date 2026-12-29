"""Stock private Django admin; all document transitions use domain services."""

from uuid import UUID

from django import forms
from django.contrib import admin, messages
from django.contrib.admin.utils import unquote
from django.core.exceptions import PermissionDenied
from django.db import IntegrityError
from django.db.models import OuterRef, Subquery
from django.http import Http404, HttpResponseRedirect
from django.template.response import TemplateResponse
from django.urls import reverse

from django_cfg.modules.django_llm.agent.chat.knowledge.base import KbError
from django_cfg.modules.django_llm.agent.chat.knowledge.docs import PathRejected

from .admin_access import can_see, operator_access, operator_has_perm
from .models import Collection, Document, Revision
from .service import MAX_BULK_APPROVE, KnowledgeService
from .services import given_heading, primary_alias
from .settings import knowledge_config


def _service(request):
    return KnowledgeService(lambda: operator_access(request))


class _ScopedAdmin(admin.ModelAdmin):
    actions = None
    scope_field = "pk"

    def _fenced_view(self, request, operation, *args, **kwargs):
        before = operator_access(request)
        response = operation(request, *args, **kwargs)
        if isinstance(response, TemplateResponse):
            response.render()
            after = operator_access(request)
            if (before != after or not can_see(request, self.model._meta.model_name)
                or (self.model is Document and not can_see(request, "revision") and operation.__name__ == "_editor")):
                raise PermissionDenied
            response["Cache-Control"] = "private, no-store"
        return response

    def changelist_view(self, request, extra_context=None):
        return self._fenced_view(request, super().changelist_view, extra_context)

    def changeform_view(self, request, object_id=None, form_url="", extra_context=None):
        return self._fenced_view(request, super().changeform_view, object_id, form_url, extra_context)

    def get_queryset(self, request):
        queryset = super().get_queryset(request)
        if not can_see(request, self.model._meta.model_name):
            return queryset.none()
        grant = operator_access(request)
        return queryset.using(primary_alias()).filter(
            **{self.scope_field + "__in": grant.read},
        )

    def has_module_permission(self, request):
        return can_see(request, self.model._meta.model_name)

    def has_view_permission(self, request, obj=None):
        return can_see(request, self.model._meta.model_name) and (
            obj is None or self._in_scope(request, obj)
        )

    def _in_scope(self, request, obj):
        return self.get_queryset(request).filter(pk=obj.pk).exists()

    def has_delete_permission(self, request, obj=None):
        return False

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


class CollectionAdmin(_ScopedAdmin):
    list_display = ("key", "title")
    search_fields = ("key", "title")
    fields = ("key", "title")
    actions = ("approve_candidates",)

    def has_publish_permission(self, request):
        return self.has_view_permission(request) and bool(operator_access(request).review)

    @admin.action(description="Approve all candidates in the selected collection", permissions=["publish"])
    def approve_candidates(self, request, queryset):
        """Confirm first, then publish exactly the revisions the page listed. Public ones are queued for indexing."""
        rows = list(queryset[:2])
        if len(rows) != 1 or rows[0].pk not in operator_access(request).review:
            self.message_user(request, "Select one permitted collection.", messages.ERROR)
            return None
        collection, service = rows[0], _service(request)
        try:
            if "confirm" in request.POST:
                result = service.approve_candidates(
                    collection_id=collection.pk, revision_ids=[UUID(pk) for pk in request.POST.getlist("revision")],
                )
                self._report(request, result)
                return None
            pending = service.pending_candidates(collection_id=collection.pk)
            total, revisions = pending.count(), list(pending.defer("markdown")[:MAX_BULK_APPROVE])
        except (KbError, ValueError):
            self.message_user(request, "Bulk approval refused.", messages.ERROR)
            return None
        if not revisions:
            self.message_user(request, "No candidates to approve in this collection.", messages.WARNING)
            return None
        config = knowledge_config()
        public = [row for row in revisions if row.document.is_public]
        request.current_app = self.admin_site.name
        return TemplateResponse(request, "admin/cfg_knowledge/collection/approve.html", {
            **self.admin_site.each_context(request),
            "title": f"Approve candidates: {collection}", "opts": self.model._meta, "collection": collection,
            "revisions": revisions, "total": total, "remaining": total - len(revisions),
            "public_count": len(public), "public_tokens": sum(row.token_estimate for row in public),
            "indexing": bool(config.auto_index and config.embedding),
            "changelist_url": reverse("admin:cfg_knowledge_collection_changelist", current_app=self.admin_site.name),
        })

    def _report(self, request, result):
        if result.approved:
            count = len(result.approved)
            self.message_user(request, f"Published {count} document{'' if count == 1 else 's'}.", messages.SUCCESS)
        if result.skipped:
            paths = Revision.objects.using(primary_alias()).filter(
                pk__in=result.skipped, document__collection_id__in=operator_access(request).read,
            ).order_by("document__path").values_list("document__path", flat=True)
            self.message_user(
                request, f"Not published: {len(result.skipped)}. They changed since the list was shown, or were "
                f"refused. {', '.join(paths)}", messages.WARNING,
            )

    def get_readonly_fields(self, request, obj=None):
        return ("key",) if obj else ()

    def has_add_permission(self, request):
        # Collection provisioning is a simple metadata operation. A scoped
        # tenant deployment provisions through its own trusted operator path.
        return (
            knowledge_config().admin_binding is None
            and can_see(request, "collection")
            and operator_has_perm(request, "cfg_knowledge.add_collection")
        )

    def has_change_permission(self, request, obj=None):
        return self.has_view_permission(request, obj) and operator_has_perm(request, "cfg_knowledge.change_collection")

    def save_model(self, request, obj, form, change):
        if change:
            if not self.has_change_permission(request, obj):
                raise PermissionDenied
            # The stable key is not editable, even on a forged form.
            original = self.get_queryset(request).get(pk=obj.pk)
            obj.key = original.key
        elif not self.has_add_permission(request):
            raise PermissionDenied
        obj.save(using=primary_alias())


class DocumentEditor(forms.Form):
    collection = forms.ModelChoiceField(queryset=Collection.objects.none())
    path = forms.CharField(max_length=500, help_text="Stable logical Markdown path, for example support/refunds.md.")
    markdown = forms.CharField(widget=forms.Textarea(attrs={"rows": 24, "cols": 100}), strip=False)
    title = forms.CharField(max_length=500, required=False, help_text="Empty: taken from the text.")
    description = forms.CharField(max_length=500, required=False, help_text="What this document answers, in one line. Empty: taken from the text.")
    language = forms.CharField(max_length=32, required=False)
    source = forms.CharField(max_length=500, required=False)
    is_public = forms.BooleanField(required=False, label="Available to admitted agents",
                                   help_text="Not internet-public. Clearing this hides every revision from agent retrieval.")
    publish = forms.BooleanField(required=False, label="Publish now",
                                 help_text="Clear to save a candidate for review.")
    expected_revision = forms.UUIDField(required=False, widget=forms.HiddenInput)

    def __init__(self, *args, collections, document=None, latest=None, editable=True, can_publish=False, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["collection"].queryset = collections
        if document is not None:
            self.initial.update(collection=document.collection_id, path=document.path, is_public=document.is_public)
            self.fields["collection"].disabled = True
            self.fields["path"].disabled = True
            if latest:
                self.initial.update(markdown=latest.markdown, language=latest.language,
                                    source=latest.source, expected_revision=latest.pk,
                                    **given_heading(latest))
        else:
            self.initial["is_public"] = True
        self.initial["publish"] = bool(can_publish and not knowledge_config().require_review)
        if not can_publish:
            self.fields["publish"].disabled = True
            self.fields["is_public"].disabled = True
        if not editable:
            for field in self.fields.values():
                field.disabled = True

    def clean_markdown(self):
        value = self.cleaned_data["markdown"]
        if not value.strip() or len(value.encode("utf-8")) > knowledge_config().max_document_bytes:
            raise forms.ValidationError("Markdown is empty or exceeds the configured size.")
        return value


class DocumentAdmin(_ScopedAdmin):
    scope_field = "collection_id"
    list_display = ("path", "collection", "is_public", "current_revision", "index_status")
    list_filter = ("is_public",)
    search_fields = ("path", "collection__key")
    list_select_related = ("collection",)
    ordering = ("collection__key", "path")
    actions = ("hide_selected", "show_selected")

    def has_publish_permission(self, request):
        return self.has_view_permission(request) and bool(operator_access(request).review)

    def _visibility(self, request, queryset, visible):
        rows = list(queryset[:2])
        if not self.has_publish_permission(request) or len(rows) != 1:
            self.message_user(request, "Select one permitted document.", messages.ERROR)
            return
        try:
            _service(request).set_visibility(document_id=rows[0].pk, is_public=visible)
        except KbError:
            self.message_user(request, "Visibility change refused.", messages.ERROR)
        else:
            self.message_user(request, "Document visibility updated.", messages.SUCCESS)

    @admin.action(description="Hide selected document from agents", permissions=["publish"])
    def hide_selected(self, request, queryset):
        self._visibility(request, queryset, False)

    @admin.action(description="Make selected document available to admitted agents", permissions=["publish"])
    def show_selected(self, request, queryset):
        self._visibility(request, queryset, True)

    def get_queryset(self, request):
        queryset = super().get_queryset(request)
        if not can_see(request, "document"):
            return queryset
        current = Revision.objects.using(primary_alias()).filter(
            document_id=OuterRef("pk"), state=Revision.State.APPROVED,
        )
        return queryset.annotate(
            _current_number=Subquery(current.values("number")[:1]),
            _index_state=Subquery(current.values("index_state")[:1]),
        )

    @admin.display(description="Published revision")
    def current_revision(self, obj):
        return obj._current_number or "Not published"

    @admin.display(description="Index")
    def index_status(self, obj):
        return dict(Revision.IndexState.choices).get(obj._index_state, "Not published")

    def has_add_permission(self, request):
        return can_see(request, "document") and bool(operator_access(request).author)

    def has_change_permission(self, request, obj=None):
        grants = operator_access(request)
        return self.has_view_permission(request, obj) and (
            bool(grants.author) if obj is None else obj.collection_id in grants.author
        )

    def _editor(self, request, obj=None):
        if not self.admin_site.has_permission(request):
            raise PermissionDenied
        if obj is None and not self.has_add_permission(request):
            raise PermissionDenied
        if obj is not None and not self.has_view_permission(request, obj):
            raise Http404
        # Documents include hidden/history metadata in private administration.
        # Raw Markdown requires its separate revision view permission.
        if not can_see(request, "revision"):
            raise PermissionDenied
        grant = operator_access(request)
        editable = self.has_add_permission(request) if obj is None else self.has_change_permission(request, obj)
        latest = None if obj is None else Revision.objects.using(primary_alias()).filter(
            document_id=obj.pk, document__collection_id__in=grant.read,
        ).order_by("-number").first()
        collections = Collection.objects.using(primary_alias()).filter(
            pk__in=grant.author if obj is None else {obj.collection_id},
        )
        can_publish = bool(grant.review) if obj is None else obj.collection_id in grant.review
        if request.method == "POST" and not editable:
            raise PermissionDenied
        form = DocumentEditor(
            request.POST if request.method == "POST" else None, collections=collections,
            document=obj, latest=latest, editable=editable, can_publish=can_publish,
        )
        if request.method == "POST" and form.is_valid():
            data = form.cleaned_data
            try:
                row = _service(request).save_document(
                    collection_id=data["collection"].pk, path=data["path"], markdown=data["markdown"],
                    language=data["language"], source=data["source"], title=data["title"] or None,
                    description=data["description"] or None, publish=data["publish"],
                    is_public=data["is_public"], create_only=obj is None,
                    check_latest=True, expected_revision_id=data["expected_revision"],
                )
            except (KbError, PathRejected, IntegrityError):
                form.add_error(None, "Document was not saved. Check permissions, content or a newer revision and try again.")
            else:
                self.message_user(request, "Knowledge revision saved.", messages.SUCCESS)
                return HttpResponseRedirect(reverse("admin:cfg_knowledge_document_change",
                                                     args=[row.document_id], current_app=self.admin_site.name))
        context = {
            **self.admin_site.each_context(request),
            "title": "Add knowledge document" if obj is None else "Knowledge document",
            "opts": self.model._meta, "form": form, "original": obj,
            "latest": latest, "editable": editable, "has_view_revision": True,
            "revision_url": (
                reverse("admin:cfg_knowledge_revision_change", args=[latest.pk], current_app=self.admin_site.name)
                if latest else None
            ),
            "changelist_url": reverse("admin:cfg_knowledge_document_changelist", current_app=self.admin_site.name),
        }
        request.current_app = self.admin_site.name
        return TemplateResponse(request, "admin/cfg_knowledge/document/editor.html", context)

    def add_view(self, request, form_url="", extra_context=None):
        return self._fenced_view(request, self._editor)

    def change_view(self, request, object_id, form_url="", extra_context=None):
        try:
            pk = UUID(unquote(object_id))
        except (ValueError, TypeError):
            raise Http404 from None
        obj = self.get_queryset(request).filter(pk=pk).first()
        if obj is None:
            raise Http404
        return self._fenced_view(request, self._editor, obj)


class RevisionAdmin(_ScopedAdmin):
    scope_field = "document__collection_id"
    list_display = ("document_path", "number", "state", "index_state", "author", "created_at")
    list_filter = ("state", "index_state")
    search_fields = ("document__path", "title")
    list_select_related = ("document", "document__collection")
    ordering = ("-created_at",)
    fields = (
        "document_path", "number", "state", "index_state", "title", "description", "markdown",
        "language", "source", "sha256", "citation", "author", "created_at",
        "reviewer", "reviewed_at", "checked_by", "checked_at", "withdrawn_by", "withdrawn_at",
    )
    readonly_fields = fields
    actions = ("approve_selected", "withdraw_selected", "reindex_selected")

    @admin.display(description="Document", ordering="document__path")
    def document_path(self, obj):
        return obj.document.path

    @admin.display(description="Immutable citation")
    def citation(self, obj):
        return obj.citation_path

    def has_publish_permission(self, request):
        return self.has_view_permission(request) and bool(operator_access(request).review)

    def _transition(self, request, queryset, name):
        # Exactly one explicit selection; no bulk paid work, bulk publish or delete.
        rows = list(queryset[:2])
        if not self.has_publish_permission(request) or len(rows) != 1:
            self.message_user(request, "Select one permitted revision.", messages.ERROR)
            return
        row = rows[0]
        try:
            getattr(_service(request), name)(document_id=row.document_id, revision_id=row.pk)
        except KbError:
            self.message_user(request, "Revision transition refused.", messages.ERROR)
        else:
            self.message_user(request, "Revision transition accepted.", messages.SUCCESS)

    @admin.action(description="Publish selected candidate", permissions=["publish"])
    def approve_selected(self, request, queryset):
        self._transition(request, queryset, "approve")

    @admin.action(description="Withdraw selected published revision", permissions=["publish"])
    def withdraw_selected(self, request, queryset):
        self._transition(request, queryset, "withdraw")

    @admin.action(description="Request index rebuild for selected revision", permissions=["publish"])
    def reindex_selected(self, request, queryset):
        self._transition(request, queryset, "request_reindex")


def register(site) -> None:
    """The three screens, unless the project has its own (``KnowledgeConfig(admin=False)``)."""
    if knowledge_config().admin:
        for model, screen in ((Collection, CollectionAdmin), (Document, DocumentAdmin), (Revision, RevisionAdmin)):
            site.register(model, screen)


register(admin.site)
