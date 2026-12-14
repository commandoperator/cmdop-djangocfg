from django.db import models


class RefreshedData(models.Model):
    """One piece of reference data, as the last successful fetch left it.

    ``error`` keeps the last failed fetch beside the good payload: a failure never empties the row.
    """

    key = models.CharField(max_length=100, primary_key=True)
    payload = models.JSONField()
    fetched_at = models.DateTimeField(help_text="When the payload was fetched (or imported)")
    source = models.CharField(max_length=20, default="fetched", help_text="fetched, imported (an old cache file) or bundled")
    content_hash = models.CharField(max_length=64, blank=True, default="")
    error = models.TextField(blank=True, default="", help_text="The last failed fetch; the payload stays in use")
    error_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "django_cfg_refreshed_data"
        verbose_name = "refreshed data"
        verbose_name_plural = "refreshed data"

    def __str__(self) -> str:
        return self.key
