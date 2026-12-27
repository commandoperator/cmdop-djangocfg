import uuid

from django.db import models
from django.utils import timezone


class FormCheckRun(models.Model):
    """One marked lead and what became of it."""

    class State(models.TextChoices):
        OPEN = "open", "Under way"
        GREEN = "green", "Green: every way is proven"
        PARTLY = "not_proven", "Not proven: a way could not be checked"
        RED = "red", "Red"

    class Half(models.TextChoices):
        SERVER = "server", "From the server: endpoint and everything behind it"
        BROWSER = "browser", "In a browser: page, script, CSP, form"

    class Step(models.TextChoices):
        PAGE = "page", "The page sends its form"
        PREFLIGHT = "preflight", "The browser may send"
        ENDPOINT = "endpoint", "The endpoint knows the mark"
        LEAD = "lead", "The lead is taken"
        WAYS = "ways", "The lead reaches everybody"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    form = models.CharField(max_length=40)
    half = models.CharField(max_length=10, choices=Half, default=Half.SERVER, db_default=Half.SERVER)
    state = models.CharField(max_length=10, choices=State, default=State.OPEN)
    step = models.CharField(max_length=10, choices=Step, default=Step.PREFLIGHT, help_text="The step it reached")
    reason = models.CharField(max_length=300, blank=True, default="")
    started_at = models.DateTimeField(default=timezone.now)
    received_at = models.DateTimeField(null=True, blank=True, help_text="When the form's view took the mark; a mark counts once")
    ended_at = models.DateTimeField(null=True, blank=True)
    cleaned_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = "django_cfg_form_check"
        ordering = ("-started_at",)
        verbose_name = "Form check"
        verbose_name_plural = "Form checks"
        indexes = [models.Index(fields=["form", "half", "-started_at"], name="cfg_form_check_latest")]

    def __str__(self) -> str:
        return f"{self.form} {self.started_at:%Y-%m-%d %H:%M} [{self.state}]"


class FormCheckProof(models.Model):
    """What one way said about the marked lead."""

    class State(models.TextChoices):
        WAITING = "waiting", "Waiting"
        PROVEN = "proven", "Proven"
        FAILED = "failed", "Failed"
        CANNOT = "not_proven", "Not proven"

    run = models.ForeignKey(FormCheckRun, on_delete=models.CASCADE, related_name="proofs")
    way = models.CharField(max_length=40)
    state = models.CharField(max_length=10, choices=State, default=State.WAITING)
    detail = models.CharField(max_length=300, blank=True, default="")
    said_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = "django_cfg_form_check"
        ordering = ("id",)
        constraints = [models.UniqueConstraint(fields=["run", "way"], name="cfg_form_check_one_per_way")]

    def __str__(self) -> str:
        return f"{self.way} [{self.state}]"
