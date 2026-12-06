"""Template helpers for database-stored letter copy.

``EmailContent`` rows keep ``{{ project_name }}`` as literal text so the same
copy works for any project. Django does not re-render a variable's *value*, so
without a filter the reader would see the braces.

``render_copy`` interpolates it against the surrounding context. It is
deliberately not ``Template(...).render()``: stored copy is edited in the admin,
and evaluating it as a template would let whoever edits it reach anything the
context holds (``{{ user.email }}``, or a tag) — a stored-template injection in
a letter that goes to every new signup. Only an explicit, closed set of
placeholders is substituted.
"""

from __future__ import annotations

from django import template

from ..services.copy_rendering import ALLOWED as ALLOWED  # Public import from the original template library.
from ..services.copy_rendering import fill_placeholders

register = template.Library()


@register.simple_tag(takes_context=True)
def render_copy(context, value):
    """Substitute the allowed placeholders in one stored string."""
    return fill_placeholders(value, context)


@register.filter(name="copy_paragraphs")
def copy_paragraphs(value):
    """A stored multi-paragraph block as a list of paragraph strings."""
    if not value:
        return []
    if isinstance(value, (list, tuple)):
        return list(value)
    return [line.strip() for line in str(value).splitlines() if line.strip()]


@register.simple_tag(takes_context=True)
def copy_or(context, copy, field, default=""):
    """``copy[field]`` when a database row supplied it, else ``default``.

    Lets one template serve both a project that loaded fixtures and one that has
    not: the row wins when present, and the template's own wording is the
    fallback rather than an empty letter.
    """
    if copy:
        value = copy.get(field) if isinstance(copy, dict) else getattr(copy, field, None)
        if value:
            return str(value)
    return default
