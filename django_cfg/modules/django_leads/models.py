from django.db import models
from django.utils import timezone


class LeadDelivery(models.Model):
    """One call that the receiver has to get: a lead, or the wish to erase one."""

    class Kind(models.TextChoices):
        LEAD = "lead", "Lead"
        ERASURE = "erasure", "Erasure"

    class State(models.TextChoices):
        WAITING = "waiting", "Waiting"
        SENT = "sent", "Sent"
        PARKED = "parked", "Parked: a person looks"
        DROPPED = "dropped", "Dropped: the person was erased first"

    kind = models.CharField(max_length=8, choices=Kind, default=Kind.LEAD)
    key = models.CharField(max_length=200)
    receiver = models.CharField(max_length=32, blank=True, default="", db_default="", help_text="Its name in lead_receivers. Empty: lead_receiver")
    body = models.BinaryField(default=bytes, help_text="The bytes as they are sent, each time the same. Emptied when the lead is settled")
    state = models.CharField(max_length=8, choices=State, default=State.WAITING)
    attempts = models.PositiveIntegerField(default=0)
    next_at = models.DateTimeField(default=timezone.now)
    locked_at = models.DateTimeField(null=True, blank=True)
    answer = models.CharField(max_length=80, blank=True, default="", help_text="The last answer, without a word of the person")
    created_at = models.DateTimeField(default=timezone.now)
    settled_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = "django_cfg_leads"
        ordering = ("-created_at",)
        verbose_name = "Lead delivery"
        verbose_name_plural = "Lead deliveries"
        constraints = [models.UniqueConstraint(fields=["kind", "key", "receiver"], name="cfg_leads_one_per_receiver")]
        indexes = [models.Index(fields=["next_at"], condition=models.Q(state="waiting"), name="cfg_leads_waiting")]

    def __str__(self) -> str:
        return f"{self.kind} {self.key}{f' to {self.receiver}' if self.receiver else ''} [{self.state}]"
