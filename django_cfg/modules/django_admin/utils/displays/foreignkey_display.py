"""A related object: a field of it, a link to its page in the admin, a quieter line below."""

import re
from typing import Any, Dict, Optional

from django.urls import NoReverseMatch, reverse
from django.utils.html import escape

from .link_display import LinkDisplay


def _read(obj: Any, name: str) -> str:
    value = getattr(obj, name, None)
    if callable(value):
        value = value()
    return "" if value is None else str(value)


def _subtitle(related: Any, config: Dict[str, Any]) -> str:
    if template := config.get('subtitle_template'):
        return re.sub(r'\{(\w+)\}', lambda found: _read(related, found[1]), template)
    names = config.get('subtitle_fields') or [name for name in (config.get('subtitle_field'),) if name]
    return config.get('subtitle_separator', ' • ').join(text for text in (_read(related, name) for name in names) if text)


class ForeignKeyDisplay:
    @classmethod
    def from_field(cls, obj: Any, field: str, config: Optional[Dict[str, Any]] = None) -> str:
        config = config or {}
        related = obj
        for part in field.split('__'):
            related = getattr(related, part, None)
        if related is None:
            return escape(config.get('null_display', '—'))
        text = _read(related, config['display_field']) or str(related)
        url = None
        if config.get('link_to_admin', True) and hasattr(related, '_meta'):
            try:
                url = reverse(f'admin:{related._meta.app_label}_{related._meta.model_name}_change', args=[getattr(related, config.get('link_field') or 'pk')])
            except NoReverseMatch:  # the related model has no page in the admin
                pass
        return LinkDisplay.lines(text, url, {**config, 'subtitle_text': _subtitle(related, config) or None})
