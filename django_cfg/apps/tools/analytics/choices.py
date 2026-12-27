"""Names without a table: importable where the analytics app is not installed (a lead says its channel and device too)."""

from django.db import models


class Channel(models.TextChoices):
    """Resolved at INGEST, never at query time.

    Umami re-runs a 12-branch CASE of ILIKE '%...%' over domain lists on every
    dashboard load — unindexable, and the reason they need 14 composite indexes.
    We classify once, on write, and store the answer.
    """

    DIRECT = "direct", "Direct"
    ORGANIC_SEARCH = "organic_search", "Organic Search"
    ORGANIC_SOCIAL = "organic_social", "Organic Social"
    ORGANIC_VIDEO = "organic_video", "Organic Video"
    # Ordered BEFORE organic_search in the classifier: an LLM referrer that
    # falls through to "search" is the most common misclassification today
    # (PostHog currently files perplexity.ai as Organic Search).
    AI = "ai", "AI Assistant"
    REFERRAL = "referral", "Referral"
    PAID_SEARCH = "paid_search", "Paid Search"
    PAID_SOCIAL = "paid_social", "Paid Social"
    EMAIL = "email", "Email"
    AFFILIATE = "affiliate", "Affiliate"
    UNKNOWN = "unknown", "Unknown"


class DeviceType(models.TextChoices):
    DESKTOP = "desktop", "Desktop"
    MOBILE = "mobile", "Mobile"
    TABLET = "tablet", "Tablet"
    BOT = "bot", "Bot"
    UNKNOWN = "unknown", "Unknown"
