from django.conf import settings
from django.db import models


class PreviewAdminRequest(models.Model):
    """Short-lived, browser-bound operator approval, not an auth credential."""
    id = models.CharField(primary_key=True, max_length=32, editable=False)
    browser_digest = models.CharField(max_length=64, editable=False)
    expires_at = models.DateTimeField(db_index=True)
    approved_user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True,
                                      on_delete=models.CASCADE)
    consumed_at = models.DateTimeField(null=True)

    class Meta:
        db_table = "core_preview_admin_request"
