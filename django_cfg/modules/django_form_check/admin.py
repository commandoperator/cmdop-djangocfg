from django.contrib import admin

from .models import FormCheckProof, FormCheckRun


class _ReadOnly:
    def has_add_permission(self, request, obj=None):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


class ProofInline(_ReadOnly, admin.TabularInline):
    model = FormCheckProof
    extra = 0


@admin.register(FormCheckRun)
class FormCheckRunAdmin(_ReadOnly, admin.ModelAdmin):
    list_display = ("form", "half", "state", "step", "reason", "started_at", "ended_at")
    list_filter = ("form", "half", "state")
    inlines = [ProofInline]
