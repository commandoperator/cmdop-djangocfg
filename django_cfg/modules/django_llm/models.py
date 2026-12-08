"""ORM models of django_llm: the per-purpose daily spend ledger (``spend.py``)."""

from django.db import models


class LLMPurposeSpend(models.Model):
    """What one LLM purpose spent on one UTC day. Money in whole micro-USD (1 USD = 1_000_000)."""

    purpose = models.CharField(max_length=120)
    day = models.DateField()
    micro_usd = models.BigIntegerField(default=0, db_default=0, help_text="All counted spend, provider cost and estimates.")
    estimated_micro_usd = models.BigIntegerField(
        default=0, db_default=0, help_text="The part counted from catalogue estimates, not from the provider's usage.cost.")
    calls = models.BigIntegerField(default=0, db_default=0)
    unpriced_calls = models.BigIntegerField(
        default=0, db_default=0, help_text="Calls whose cost was not known (counted, but add 0 USD).")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        app_label = "django_llm"
        db_table = "django_llm_purpose_spend"
        constraints = [models.UniqueConstraint(fields=["purpose", "day"], name="django_llm_purpose_spend_unique_day")]
        indexes = [models.Index(fields=["day"], name="django_llm_spend_day_idx")]
        verbose_name = "LLM purpose spend"
        verbose_name_plural = "LLM purpose spend"

    def __str__(self) -> str:
        return f"{self.purpose} {self.day} {self.micro_usd / 1_000_000:.6f} USD"
