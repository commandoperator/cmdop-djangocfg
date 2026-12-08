from django.contrib import admin

from django_cfg.apps.tools.chat.models import Attachment, Handoff, Message, Thread
from django_cfg.modules.django_llm.agent.chat.admin import AttachmentAdminMixin, MessageAdminMixin, ThreadAdminMixin


@admin.register(Thread)
class ThreadAdmin(ThreadAdminMixin, admin.ModelAdmin):
    pass


@admin.register(Message)
class MessageAdmin(MessageAdminMixin, admin.ModelAdmin):
    pass


@admin.register(Attachment)
class AttachmentAdmin(AttachmentAdminMixin, admin.ModelAdmin):
    pass


@admin.register(Handoff)
class HandoffAdmin(admin.ModelAdmin):
    """Requests for a person. The list never shows contact; the detail page unseals it for staff who open one request."""

    list_display = ("created_at", "state", "kind", "site", "consent_version")
    list_filter = ("state", "kind")
    date_hierarchy = "created_at"
    fields = ("created_at", "state", "kind", "site", "thread", "summary", "contact_view", "consent_version", "transcript_consent")
    readonly_fields = ("created_at", "kind", "site", "thread", "summary", "contact_view", "consent_version", "transcript_consent")

    def has_add_permission(self, request):
        return False

    @admin.display(description="Contact")
    def contact_view(self, obj):
        from django.utils.html import format_html_join

        from django_cfg.apps.tools.chat.handoff import get_desk
        from django_cfg.modules.django_llm.agent.chat.handoff import unseal

        desk = get_desk()
        try:
            contact = unseal(obj.contact, desk.key if desk is not None else None)
        except Exception:  # noqa: BLE001 - a rotated key: say so, never show the ciphertext
            return "(cannot be read with the current keys)"
        return format_html_join("", "<div><b>{}</b>: {}</div>", ((k, v) for k, v in contact.items()))
