from django.contrib import admin

from .models import ContactRequest


@admin.register(ContactRequest)
class ContactRequestAdmin(admin.ModelAdmin):
    list_display = ["id", "name", "email", "mailed_at", "created_at"]
    readonly_fields = ["visit", "mailed_at", "created_at"]

    def get_queryset(self, request):
        return ContactRequest.objects.without_checks()
