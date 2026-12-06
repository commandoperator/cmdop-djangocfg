"""Render the approved placeholders in a stored email subject or body."""

# Order matters when a replacement contains a later placeholder.
ALLOWED = ("project_name", "site_name", "site_url", "support_email", "logo_url", "otp_code")


def fill_placeholders(value, context) -> str:
    """Return plain text using values from a mapping or Django template Context."""
    if not value:
        return ""
    text = str(value)
    for name in ALLOWED:
        if name in context:
            replacement = str(context[name] or "")
            text = text.replace("{{ %s }}" % name, replacement)
            text = text.replace("{{%s}}" % name, replacement)
    return text
