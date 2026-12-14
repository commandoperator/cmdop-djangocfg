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
    # The settings module has not yet published REST_FRAMEWORK. The generated dict is only a
    # bootstrap answer: a project (or the settings module) may still extend or replace it, so
    # once Django is configured DRF reads the published REST_FRAMEWORK instead (a frozen
    # partial preload kept DEFAULT_SCHEMA_CLASS at DRF's own AutoSchema: drf_spectacular.E001).
    api_settings._user_settings = _BootstrapRestFramework(rest_framework_settings)


class _BootstrapRestFramework(dict):
    """The generated REST_FRAMEWORK until Django is configured, then the published one."""

    def _live(self):
        from django.conf import settings

        if settings.configured:
            published = getattr(settings, "REST_FRAMEWORK", None)
            if isinstance(published, dict) and published is not self:
                return published
        return None

    def __getitem__(self, key):
        live = self._live()
        return live[key] if live is not None else super().__getitem__(key)

    def __contains__(self, key):
        live = self._live()
        return key in live if live is not None else super().__contains__(key)

    def get(self, key, default=None):
        live = self._live()
        return live.get(key, default) if live is not None else super().get(key, default)
