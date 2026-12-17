"""AnalyticsIngestDrop — why the collect endpoint accepted a request and wrote nothing.

The endpoint always answers 202 (a bot told it was filtered adjusts), so without
this table a dropped request leaves no trace an operator can count. One row per
(UTC day, domain, reason), upserted per dropped request by ``services/drops.py``.

``domain`` is a known ``AnalyticsSite`` domain or ``""``: an unknown domain is
attacker-controlled, and storing it would let anyone grow this table without bound.
"""

from __future__ import annotations

from django.db import models


class DropReason(models.TextChoices):
    INVALID_PAYLOAD = "invalid_payload", "Invalid payload"
    UNKNOWN_SITE = "unknown_site", "Unknown site"
    INACTIVE_SITE = "inactive_site", "Site switched off"
    BOT = "bot", "Bot user agent"
    ERROR = "error", "Server error"


class AnalyticsIngestDrop(models.Model):
    day = models.DateField()
    domain = models.CharField(max_length=255, blank=True, default="")
    reason = models.CharField(max_length=32, choices=DropReason.choices)
    count = models.PositiveBigIntegerField(default=0)
    last_seen = models.DateTimeField()

    class Meta:
        app_label = "cfg_analytics"
        db_table = "cfg_analytics_ingest_drop"
        verbose_name = "Dropped ingest request"
        verbose_name_plural = "Dropped ingest requests"
        ordering = ["-day", "domain", "reason"]
        constraints = [
            models.UniqueConstraint(fields=["day", "domain", "reason"], name="cfg_analytics_drop_day_domain_reason"),
        ]

    def __str__(self) -> str:
        return f"{self.day} {self.domain or '(unknown)'} {self.reason}: {self.count}"
