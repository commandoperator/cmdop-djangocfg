from django.contrib import admin

from .models import RefreshedData


@admin.register(RefreshedData)
class RefreshedDataAdmin(admin.ModelAdmin):
    """Read-only: the scheduled jobs write these rows."""

    list_display = ("key", "fetched_at", "source", "error_at", "updated_at")
    readonly_fields = ("key", "payload", "fetched_at", "source", "content_hash", "error", "error_at", "updated_at")

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False
