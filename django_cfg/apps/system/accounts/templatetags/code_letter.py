from django import template
from django.utils.html import format_html

from ..utils.code_letter import after_code, code_letter

register = template.Library()


@register.simple_tag(takes_context=True)
def code_letter_words(context) -> dict:
    """The sentences of the code letter in the letter's language, filled in. ``questions`` is empty for a site without a support address."""
    words = code_letter(context.get("locale"))
    address = context.get("support_email")
    return {
        "title": words.title,
        "lead": words.lead,
        "valid": words.valid.format(minutes=context.get("expires_minutes")),
        "preview": after_code(context.get("otp_code"), words.subject.format(site=context.get("site_name"))),
        "note": words.no_account if context.get("is_new_user") else words.known,
        "questions": words.questions.format(address=address) if address else "",
        "questions_html": format_html(words.questions, address=format_html('<a href="mailto:{0}">{0}</a>', address)) if address else "",
        "automatic": words.automatic,
    }
