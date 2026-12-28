"""System checks of sign-in: the OAuth setup (findings: ``services/oauth/diagnostics.py``) and the token lifetimes."""

from datetime import timedelta

from django.conf import settings
from django.core.checks import Info, Warning, register


@register("django_cfg")
def check_oauth_setup(app_configs, **kwargs):
    from .services.oauth.diagnostics import collect_findings

    return [Warning(f.message, hint=f.hint or None, id=f.id) for f in collect_findings()]


def _words(span: timedelta) -> str:
    minutes = int(span.total_seconds() // 60)
    for size, word in ((1440, "day"), (60, "hour"), (1, "minute")):
        if minutes >= size and minutes % size == 0:
            return f"{minutes // size} {word}{'' if minutes == size else 's'}"
    return f"{int(span.total_seconds())} seconds"


@register("django_cfg")
def check_default_authentication(app_configs, **kwargs):
    """A project's own ``REST_FRAMEWORK`` without a class for our tokens: signed-in people get refusals, and nothing says why."""
    from rest_framework.settings import api_settings
    from rest_framework_simplejwt.authentication import JWTAuthentication

    if any(isinstance(cls, type) and issubclass(cls, JWTAuthentication) for cls in api_settings.DEFAULT_AUTHENTICATION_CLASSES):
        return []
    return [Warning(
        "REST_FRAMEWORK['DEFAULT_AUTHENTICATION_CLASSES'] has no class that reads the token of a signed-in person, so views of django-cfg "
        "that use the default answer 401 or 403 to everybody: connecting Google or GitHub, the second factor, connected programs, payments.",
        hint="Add 'django_cfg.middleware.authentication.JWTAuthenticationWithLastLogin' as the first one, or leave the key out.",
        id="django_cfg.W082",
    )]


@register("django_cfg")
def check_token_lifetimes(app_configs, **kwargs):
    """No ``jwt`` in the config: SimpleJWT's own lifetimes apply, and nothing else says so.

    Never a silent default instead: it would make the sessions of a running project a year long.
    """
    from rest_framework_simplejwt.settings import api_settings

    from django_cfg.core.state import get_current_config

    config = get_current_config()
    if config is None or getattr(config, "jwt", None) is not None or getattr(settings, "SIMPLE_JWT", None):
        return []
    return [Info(
        f"The config has no `jwt`, so SimpleJWT's own lifetimes apply: people sign in again {_words(api_settings.REFRESH_TOKEN_LIFETIME)} "
        f"after the last sign-in, and an access token lives {_words(api_settings.ACCESS_TOKEN_LIFETIME)}.",
        hint="`jwt = JWTConfig()` keeps people signed in for a year. To keep the short lifetimes and say so: "
             "`jwt = JWTConfig(access_token_lifetime_minutes=5, refresh_token_lifetime_days=1, rotate_refresh_tokens=False)`.",
        id="django_cfg.I067",
    )]
