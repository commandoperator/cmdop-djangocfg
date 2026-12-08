"""Django app configuration for the ready chat."""

from django.apps import AppConfig


class ChatAppConfig(AppConfig):
    name = "django_cfg.apps.tools.chat"
    label = "cfg_chat"
    verbose_name = "Assistant chat"
    default_auto_field = "django.db.models.BigAutoField"

    def ready(self) -> None:
        from django.core import checks

        from .kinds import register_default_kind

        register_default_kind()
        checks.register(public_cache_check, checks.Tags.caches)


def public_cache_check(app_configs=None, **kwargs):
    """A public chat keeps visitor counters and revoked tokens in the cache: a dummy cache turns every cap off, a per-process
    one splits them between workers."""
    from django.conf import settings
    from django.core import checks

    from .settings import chat_config

    if chat_config().audience != "public":
        return []
    backend = str(settings.CACHES.get("default", {}).get("BACKEND", ""))
    if backend.endswith("DummyCache"):
        return [checks.Error("ChatConfig(audience='public') needs a real shared cache: with DummyCache no visitor cap or token revocation works.", id="cfg_chat.E001")]
    if backend.endswith("LocMemCache") and not settings.DEBUG:
        return [checks.Warning("ChatConfig(audience='public') with LocMemCache: each worker counts visitors on its own; use Redis.", id="cfg_chat.W001")]
    return []
