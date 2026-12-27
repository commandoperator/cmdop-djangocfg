"""What the form check sends, and how its rows go away again (`FormCheck` in `api/settings/builders/form_checks.py`)."""

from .models import ContactRequest


def lead(run) -> dict:
    return {"name": "Form check", "email": "team+form-check@example.com", "message": f"Form check {run.pk}"}


def clean(ids) -> None:
    ContactRequest.objects.filter(form_check__in=ids).delete()
