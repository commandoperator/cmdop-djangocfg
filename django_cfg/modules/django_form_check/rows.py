"""The mark on the project's own rows."""

from __future__ import annotations

from django.db import models


class FormCheckQuerySet(models.QuerySet):
    def without_checks(self):
        """What people sent. Every list, count, export and letter starts here."""
        return self.filter(form_check=None)


class FormCheckRow(models.Model):
    """A row that a form makes: `form_check` holds the run when a check sent it, not a person.

    The plain manager shows all rows, because the admin and `clean` need the checks too. With a manager of your own, build it from `FormCheckQuerySet`.
    """

    form_check = models.UUIDField(null=True, blank=True, editable=False, help_text="Set when a form check sent it, not a person")

    objects = FormCheckQuerySet.as_manager()

    class Meta:
        abstract = True


def person_or_check(person: str, name: str) -> models.CheckConstraint:
    """For a form that only an account may send: a row has its person or its check, never neither and never both."""
    of_a_person = models.Q(**{f"{person}__isnull": False, "form_check__isnull": True})
    return models.CheckConstraint(condition=of_a_person | models.Q(**{f"{person}__isnull": True, "form_check__isnull": False}), name=name)
