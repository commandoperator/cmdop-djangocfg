from django.db import models

from django_cfg.modules.django_form_check import FormCheckRow


class ContactRequest(FormCheckRow):  # `objects.without_checks()` is what people sent: every list, count and export starts there
    name = models.CharField(max_length=120)
    email = models.EmailField()
    message = models.TextField(max_length=4000)
    visit = models.JSONField(null=True, blank=True, editable=False, help_text="What the site knows about the visitor: `Visit.wire()` of django_leads")
    mailed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"request #{self.pk}"
