"""DRF integration utilities for django_cfg."""


def reload_drf_api_settings(rest_framework_settings: dict) -> None:
    """Preload generated settings during Django's settings-module bootstrap.

    DRF may have cached defaults before the settings module has completed.
    Invalidate through DRF's own reload API before preloading the generated
    settings. Never discard its cached-attribute bookkeeping.

    After Django's settings are configured, generating a candidate config
    is not authority to apply it to the live DRF process. Normal Django
    setting changes already notify DRF through setting_changed.
    """
    if not rest_framework_settings:
        return

    from django.conf import settings

    if settings.configured:
        return

    try:
        from rest_framework.settings import api_settings
    except ImportError:
        # DRF is optional for non-API deployments.
        return

    api_settings.reload()
    # The settings module has not yet published REST_FRAMEWORK.
    # Retain the existing bootstrap preload, not a second settings cache.
    api_settings._user_settings = rest_framework_settings
