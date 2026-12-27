"""What the form check sends, and how its rows go away again (`FormCheck` in `api/settings/builders/form_checks.py`)."""

from django.utils import timezone

from .models import ContactRequest


def lead(run) -> dict:
    at = timezone.now().isoformat()
    visit = {"visits": 1, "firstSeenAt": at, "activeSeconds": 60, "pageCount": 1, "pages": [{"at": at, "path": "/form-check", "title": "Form check"}]}
    return {"name": "Form check", "email": "team+form-check@example.com", "message": f"Form check {run.pk}", "visit": visit}


def clean(ids) -> None:
    ContactRequest.objects.filter(form_check__in=ids).delete()
