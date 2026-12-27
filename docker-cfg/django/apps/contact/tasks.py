"""The way to a person. A form check takes the same one, so there is no second path that only the check uses."""

import django_rq
from django.utils import timezone

from django_cfg.modules import django_form_check as form_check
from django_cfg.modules.django_email import DjangoEmailService, get_admin_emails, mail_result

from .models import ContactRequest


@django_rq.job("default")
def tell_the_team(request_id: int) -> None:
    row = ContactRequest.objects.get(pk=request_id)
    team = get_admin_emails()
    if not team:
        form_check.fail(row.form_check, "mail", "ADMIN_EMAILS is empty: nobody would get it")
        return
    # `recipients` gives a check the plus form of the same addresses; the mail server's answer is the proof.
    with mail_result(form_check.answer(row.form_check, "mail")):
        DjangoEmailService().send_simple(
            subject=f"Contact: {row.name}", message=f"{row.name} <{row.email}>\n\n{row.message}",
            recipient_list=form_check.recipients(row.form_check, team), log_key="contact",
        )
    ContactRequest.objects.filter(pk=row.pk).update(mailed_at=timezone.now())
