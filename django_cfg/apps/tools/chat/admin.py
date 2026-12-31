from django.contrib import admin, messages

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

    list_display = ("created_at", "state", "kind", "site", "email_note", "telegram_note", "lead_note", "consent_version")
    list_filter = ("state", "email_note", "telegram_note", "lead_note", "kind")
    actions = ("send_again",)
    date_hierarchy = "created_at"
    fields = ("created_at", "state", "kind", "site", "thread", "summary", "contact_view", "email_note", "telegram_note", "lead_note", "consent_version", "consent_language", "page", "transcript_consent")
    readonly_fields = ("created_at", "kind", "site", "thread", "summary", "contact_view", "email_note", "telegram_note", "lead_note", "consent_version", "consent_language", "page", "transcript_consent")

    def has_add_permission(self, request):
        return False

    @admin.action(description="Send the notes (again) for selected requests", permissions=["change"])
    def send_again(self, request, queryset):
        from django_cfg.apps.tools.chat.handoff import get_desk, send_notes
        from django_cfg.apps.tools.chat.settings import chat_config
        from django_cfg.modules.django_llm.agent.chat.handoff import unseal

        cfg, desk = chat_config().handoff, get_desk()
        if cfg is None or desk is None or not (cfg.telegram or cfg.email):
            self.message_user(request, "The notes are off (ChatConfig.handoff.email, telegram).", messages.ERROR)
            return
        queued = unreadable = 0
        for row in queryset.order_by("created_at"):
            try:
                contact = unseal(row.contact, desk.key)
            except Exception:  # noqa: BLE001 - a rotated key: a note without a contact helps nobody
                unreadable += 1
                continue
            send_notes(row, contact)
            queued += 1
        if queued:
            self.message_user(request, f"Queued: {queued}. The note columns show what was delivered.", messages.SUCCESS)
        if unreadable:
            self.message_user(request, f"Not sent: {unreadable}. The contact cannot be read with the current keys.", messages.ERROR)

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
