"""The way to a person. A form check takes the same one, so there is no second path that only the check uses."""

from zoneinfo import ZoneInfo

import django_rq
from django.utils import timezone

from django_cfg.modules import django_form_check as form_check
from django_cfg.modules.django_leads.visit import Device, Place, Visit
from django_cfg.modules.django_email import DjangoEmailService, get_admin_emails, mail_result

from .models import ContactRequest


def about_the_visitor(said: dict | None, sent_at) -> str:
    """A few lines under the message. The words are the project's; what is not known is left out."""
    if not said:
        return ""
    visit = Visit.model_validate(said)
    place, device, first = visit.place or Place(), visit.device or Device(), visit.first
    zone = visit.timezone or place.timezone
    clock = ZoneInfo(zone or "UTC")
    engaged = [f"visit {visit.visits}" if visit.visits else "", f"{visit.page_count} pages" if visit.page_count else "",
               f"{max(1, round(visit.active_seconds / 60))} min active" if visit.active_seconds else ""]
    facts = {
        "Where": ", ".join(filter(None, [place.city, place.region, place.country])),
        "Their time": sent_at.astimezone(clock).strftime("%a %H:%M") + f" ({zone})" if zone else "",
        "Found us": " / ".join(filter(None, [first.channel.replace("_", " "), first.campaign, first.referrer])) if first else "",
        "Engagement": ", ".join(filter(None, engaged)),
        "Device": ", ".join(filter(None, [device.type, device.os, device.browser])),
        "Pages": "".join(f"\n  {page.at.astimezone(clock):%H:%M} {page.title or page.path}" for page in visit.pages),
    }
    return "\n\n" + "\n".join(f"{name}: {fact}" for name, fact in facts.items() if fact)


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
            subject=f"Contact: {row.name}", message=f"{row.name} <{row.email}>\n\n{row.message}{about_the_visitor(row.visit, row.created_at)}",
            recipient_list=form_check.recipients(row.form_check, team), log_key="contact",
        )
    ContactRequest.objects.filter(pk=row.pk).update(mailed_at=timezone.now())
