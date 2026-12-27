from django.contrib import admin, messages

from . import delivery
from .models import LeadDelivery


@admin.register(LeadDelivery)
class LeadDeliveryAdmin(admin.ModelAdmin):
    """Where each lead stands. The words of the person are not shown: they stand in the project's own row."""

    list_display = ("key", "kind", "receiver", "state", "attempts", "answer", "next_at", "created_at", "settled_at")
    list_filter = ("state", "kind", "receiver")
    search_fields = ("key",)
    exclude = ("body",)
    actions = ["send_again"]

    def changelist_view(self, request, extra_context=None):
        if request.method == "GET" and self.has_view_permission(request):
            for now in delivery.standings():
                if now.waiting or now.parked:
                    self.message_user(request, str(now), messages.INFO if now.fine else messages.WARNING)
        return super().changelist_view(request, extra_context)

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False  # a waiting row is the only copy of the bytes that the receiver may already know

    def has_send_permission(self, request):
        return request.user.has_perm("django_cfg_leads.change_leaddelivery")

    @admin.action(description="Send again", permissions=["send"])
    def send_again(self, request, queryset):
        rows = list(queryset)
        sent = sum(delivery.again(row) for row in rows)
        self.message_user(request, f"{sent} of {len(rows)} will be sent again. Sent and dropped ones are left alone.", messages.SUCCESS if sent else messages.WARNING)
