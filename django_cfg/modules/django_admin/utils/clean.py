"""HTML that a display method wrote by hand, made harmless.

A method that answers a plain string with tags is shown as HTML, as it always was. The string may hold what a visitor typed
into a name, so everything that can run (scripts, ``on...`` handlers, ``javascript:``) is taken out. ``format_html`` is still
the right way: its result is a ``SafeString`` and passes untouched.
"""

from __future__ import annotations

from django.utils.safestring import SafeString, mark_safe

_EXTRA_TAGS = {"button", "progress", "meter", "svg", "path", "circle", "rect", "line", "polyline", "g", "section", "label"}
_ATTRIBUTES = {
    "class", "style", "title", "id", "role", "width", "height", "alt", "loading", "viewBox", "viewbox", "fill", "stroke",
    "stroke-width", "stroke-linecap", "stroke-linejoin", "d", "cx", "cy", "r", "x", "y", "x1", "x2", "y1", "y2", "points", "xmlns",
}


def clean_html(value) -> SafeString:
    """``value`` as HTML without anything that runs. A ``SafeString`` is returned as it is."""
    if isinstance(value, SafeString):
        return value
    import nh3

    attributes = {tag: set(names) for tag, names in nh3.ALLOWED_ATTRIBUTES.items()}
    attributes["*"] = attributes.get("*", set()) | _ATTRIBUTES
    attributes["a"] = attributes.get("a", set()) | {"target", "href"}
    return mark_safe(nh3.clean(
        str(value), tags=nh3.ALLOWED_TAGS | _EXTRA_TAGS, attributes=attributes, link_rel=None,
        generic_attribute_prefixes={"data-", "aria-"},
    ))


__all__ = ["clean_html"]
