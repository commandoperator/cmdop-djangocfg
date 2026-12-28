from django.contrib import admin, messages

from . import connections
from .models import MCPConnection


@admin.register(MCPConnection)
class MCPConnectionAdmin(admin.ModelAdmin):
    """Which programs people connected. An operator can end one, and make or change none."""

    list_display = ("client_name", "client_host", "user", "profile", "began_by", "value", "created_at", "last_used_at", "expires_at", "ended_at")
    list_filter = ("profile", "began_by", "ended_at")
    search_fields = ("client_name", "client_host", "value")
    list_select_related = ("user",)
    exclude = ("origin", "key_generation", "session_generation")
    actions = ["end_now"]

    def get_queryset(self, request):
        return super().get_queryset(request).filter(started_at__isnull=False)

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    def has_end_permission(self, request):
        return request.user.has_perm("django_cfg_mcp.change_mcpconnection")

    @admin.action(description="End these connections", permissions=["end"])
    def end_now(self, request, queryset):
        rows = list(queryset.filter(ended_at__isnull=True))
        for row in rows:
            connections.end(row)
        self.message_user(request, f"{len(rows)} ended. The programs are refused from their next call on.", messages.SUCCESS)
