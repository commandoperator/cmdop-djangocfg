"""
List display builders for admin list view.

Builds list_display, list_display_links and generates display methods.
"""

import logging
from typing import TYPE_CHECKING, Any, List

from ...utils.clean import clean_html
from ...widgets import WidgetRegistry

if TYPE_CHECKING:
    from ...config import AdminConfig

logger = logging.getLogger(__name__)


def _get_nested_value(obj: Any, field_name: str) -> Any:
    """Get value from possibly nested field (e.g., 'cdn_file__file')."""
    if '__' not in field_name:
        return getattr(obj, field_name, None)

    parts = field_name.split("__")
    value = obj
    for part in parts:
        if value is None:
            return None
        value = getattr(value, part, None)
    return value


def build_list_display(cls, config: 'AdminConfig') -> List[str]:
    """
    Build list_display with generated display methods.

    Args:
        cls: The admin class to add methods to
        config: AdminConfig instance

    Returns:
        List of field names for list_display
    """
    result = []
    # Get list_display_links for detecting link fields
    link_fields = config.list_display_links or []
    # Editable fields must remain as raw model field names in list_display
    # (Django renders them as form inputs, display methods are not used)
    editable_fields = set(config.list_editable) if config.list_editable else set()

    for field_name in config.list_display:
        if field_name in editable_fields:
            result.append(field_name)
            continue

        # Check if we have a FieldConfig for this field
        field_config = config.get_display_field_config(field_name)

        if field_config and field_config.ui_widget:
            # Check if this field is a link field
            is_link = field_name in link_fields
            # Generate display method for this field
            method_name = f"{field_name}_display"
            display_method = generate_display_method(field_config, is_link=is_link)
            setattr(cls, method_name, display_method)
            result.append(method_name)
        else:
            # Use field as-is
            result.append(field_name)

    return result


def build_list_display_links(config: 'AdminConfig') -> List[str]:
    """
    Build list_display_links with correct field names.

    If a field has a display_field config with ui_widget, it will be renamed
    to {field_name}_display in list_display. We need to apply the same
    transformation to list_display_links so Django can find the matching field.

    Args:
        config: AdminConfig instance

    Returns:
        List of field names for list_display_links
    """
    result = []

    for field_name in config.list_display_links:
        # Check if we have a FieldConfig for this field
        field_config = config.get_display_field_config(field_name)

        if field_config and field_config.ui_widget:
            # Field was renamed to {field_name}_display
            result.append(f"{field_name}_display")
        else:
            # Use field as-is
            result.append(field_name)

    return result


def render_header(value):
    """
    Render a header cell (``FieldConfig.header=True``) on the stock admin.

    A ``[title, subtitle, initials, avatar]`` list is rendered with
    ``HtmlBuilder.header()`` (avatar initials, title, muted subtitle).
    """
    from ...utils import HtmlBuilder

    if not isinstance(value, (list, tuple)):
        return value
    items = list(value) + [None] * 4
    title, subtitle, initials, avatar = items[:4]
    if isinstance(avatar, dict) and avatar.get("show") is False:
        initials = None
    if isinstance(subtitle, (list, tuple)):  # (value, []) shape: no subtitle
        subtitle = None
    return HtmlBuilder.header(
        title=str(title) if title is not None else "",
        subtitle=str(subtitle) if subtitle else None,
        initials=str(initials) if initials else None,
    )


# Fields that draw from something else than their own value: a virtual name is right for them
_DRAWN_FROM = ('link_field', 'static_text', 'rows', 'fallback_field', 'badge_rules', 'source_file', 'source_field')


def generate_display_method(field_config, is_link: bool = False):
    """
    Generate display method from FieldConfig.

    Args:
        field_config: FieldConfig instance
        is_link: Whether this field is in list_display_links

    Returns:
        Display method function
    """

    def display_method(self, obj):
        # Get field value (supports __ notation for FK traversal)
        value = _get_nested_value(obj, field_config.name)

        if value is None and not any(getattr(field_config, name, None) for name in _DRAWN_FROM):
            empty = field_config.empty_value
            # For header fields, return tuple format
            return empty

        # Render using widget
        if field_config.ui_widget:
            widget_config = field_config.get_widget_config()
            # Add is_link flag for link styling
            widget_config['is_link'] = is_link
            rendered = WidgetRegistry.render(
                field_config.ui_widget,
                obj,
                field_config.name,
                widget_config
            )

            # Widget returns the result - could be string, list, or tuple
            # For header widgets (user_avatar), they return list format directly
            # For other widgets, wrap in safe string
            if rendered is None:
                rendered = field_config.empty_value

            # A list (user_avatar widget) is a header cell: title, subtitle, initials, avatar
            if isinstance(rendered, (list, tuple)):
                return render_header(rendered)

            return clean_html(rendered)

        return value

    # Set display method attributes
    display_method.short_description = field_config.title or field_config.name.replace('_', ' ').title()

    if field_config.ordering:
        display_method.admin_order_field = field_config.ordering

    # Check if field has boolean attribute (only for BooleanField or base FieldConfig)
    if hasattr(field_config, 'boolean') and field_config.boolean:
        display_method.boolean = True

    return display_method
