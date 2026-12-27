from django.db import models


class VisitorRequests(models.Manager):
    """What people sent. A form check is not one of them: every list, count and export starts here."""

    def get_queryset(self):
        return super().get_queryset().filter(form_check=None)


class ContactRequest(models.Model):
    name = models.CharField(max_length=120)
    email = models.EmailField()
    message = models.TextField(max_length=4000)
    form_check = models.UUIDField(null=True, blank=True, editable=False, help_text="Set when a form check sent it, not a person")
    visit = models.JSONField(null=True, blank=True, editable=False, help_text="What the site knows about the visitor: `Visit.wire()` of django_leads")
    mailed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    objects = models.Manager()
    from_visitors = VisitorRequests()

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"request #{self.pk}"
