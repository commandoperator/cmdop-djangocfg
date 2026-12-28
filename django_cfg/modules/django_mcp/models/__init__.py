"""MCP models for persistence."""

import uuid
from django.conf import settings
from django.db import models


class MCPAuditLog(models.Model):
    """
    Audit log for all MCP operations.

    Tracks every agent query for security analysis and anomaly detection.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    session_id = models.CharField(max_length=100, db_index=True)
    tool_name = models.CharField(max_length=50, db_index=True)
    sql_preview = models.TextField(blank=True, help_text="First 500 chars of SQL")
    params_preview = models.JSONField(default=dict, blank=True)

    # Performance metrics
    cost = models.FloatField(default=0, help_text="EXPLAIN total cost")
    rows_returned = models.IntegerField(default=0)
    execution_ms = models.FloatField(default=0)
    scan_type = models.CharField(max_length=20, blank=True, help_text="sequential, index, bitmap")

    # Result status
    success = models.BooleanField(default=True)
    error_message = models.TextField(blank=True)

    # Context
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.TextField(blank=True)

    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['session_id', '-created_at']),
            models.Index(fields=['tool_name', '-created_at']),
            models.Index(fields=['-created_at']),
        ]

    def __str__(self):
        status = "OK" if self.success else f"ERR: {self.error_message[:50]}"
        return f"MCP {self.tool_name} — {self.rows_returned} rows, {self.execution_ms:.0f}ms — {status}"



class MCPConnection(models.Model):
    """A program that a person connected (``django_mcp/connections.py``). Holds no token and no part of one that would open anything."""

    class BeganBy(models.TextChoices):
        CONSENT = "consent", "Consent page"
        SETUP_CODE = "setup_code", "Setup code"
        EARLIER = "earlier", "Before connections had rows"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="django_cfg_mcp_connections")
    profile = models.CharField(max_length=64)
    client_name = models.CharField(max_length=200, blank=True, help_text="What the program calls itself.")
    client_host = models.CharField(max_length=255, blank=True, help_text="Where its sign-in returns to.")
    began_by = models.CharField(max_length=16, choices=BeganBy.choices)
    value = models.CharField(max_length=200, blank=True, help_text="The project's own word on it (grant_terms).")
    created_at = models.DateTimeField(auto_now_add=True)
    started_at = models.DateTimeField(null=True, blank=True, help_text="When the program fetched its first token.")
    last_used_at = models.DateTimeField(null=True, blank=True, help_text="Exact to ten minutes.")
    expires_at = models.DateTimeField(null=True, blank=True)
    ended_at = models.DateTimeField(null=True, blank=True)
    # The person's generations when it began: a sign-out everywhere or a new API key ends every connection from before.
    key_generation = models.BigIntegerField(default=0)
    session_generation = models.BigIntegerField(default=0)
    origin = models.CharField(max_length=64, null=True, blank=True, unique=True, editable=False, help_text="Digest of the refresh token that it was made from.")

    class Meta:
        verbose_name = "Connected program"
        verbose_name_plural = "Connected programs"
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.client_name or 'program'} ({self.began_by})"
