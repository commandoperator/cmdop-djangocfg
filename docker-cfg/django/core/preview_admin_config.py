"""Explicit, local development-only configuration. No request can enable it."""
import os
from urllib.parse import urlsplit

from django.core.exceptions import ImproperlyConfigured


def configured(config):
    value = os.environ.get("DJANGOCFG_PRIVATE_PREVIEW_ADMIN", "")
    if value in ("", "0"):
        return False
    if value != "1":
        raise ImproperlyConfigured("Use 0 or 1 for private preview admin")
    if not (config.is_development and config.debug and not config.is_production
            and not config.is_test
            and os.environ.get("IS_DEV", "").lower() == "true"
            and os.environ.get("IS_PROD", "").lower() in ("", "false")
            and os.environ.get("IS_TEST", "").lower() in ("", "false")):
        raise ImproperlyConfigured("Private preview admin requires explicit development mode")
    from api.environment.loader import DEVELOPMENT_SECRET_KEY
    if (config.secret_key == DEVELOPMENT_SECRET_KEY or len(config.secret_key) < 50):
        raise ImproperlyConfigured("Private preview admin requires a dedicated instance secret")
    # Initial implementation is only for owner-private loopback previews.
    # Native Gate HTTPS/origin policy needs separate real integration.
    for origin in (config.api_url, config.site_url):
        url = urlsplit(str(origin))
        if (url.scheme not in ("http", "https") or url.hostname not in
                ("localhost", "127.0.0.1", "::1") or url.username or url.password):
            raise ImproperlyConfigured("Private preview admin requires local preview origins")
    return True
