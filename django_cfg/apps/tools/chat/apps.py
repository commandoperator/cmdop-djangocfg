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
        checks.register(task_check)
        checks.register(spend_check, deploy=True)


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


def spend_check(app_configs=None, **kwargs):
    """`check --deploy`: the money of a chat with `spend` ends soon, is nearly spent, or is not there."""
    from django.core import checks
    from django.db import DatabaseError

    from .settings import chat_config
    from .spend_watch import troubles

    try:
        return [checks.Warning(trouble.text, id="cfg_chat.W003") for trouble in troubles(chat_config())]
    except DatabaseError:
        return []  # no database in a build, or not migrated yet: the daily job looks again


def task_check(app_configs=None, **kwargs):
    """An override of the chat's task without a price, or with a model that ended, is said at start and not at the first message."""
    from django.core import checks

    from django_cfg.modules.django_llm.catalog.tasks import task_policy

    from .settings import chat_config

    cfg = chat_config()
    if not cfg.enabled or not cfg.task:
        return []
    try:
        task_policy(cfg.task)
    except ValueError as exc:
        return [checks.Error(f"ChatConfig(task={cfg.task!r}): {exc}", id="cfg_chat.E002")]
    if cfg.spend is not None:
        from django_cfg.modules.django_llm.agent.chat.admission import MonetaryPolicy

        from .spend import DjangoSpendLedger

        why = MonetaryPolicy(cfg.spend, DjangoSpendLedger()).not_approved(cfg.task)
        if why:  # a warning: the chat waits, the rest of the project starts
            return [checks.Warning(why, id="cfg_chat.W002")]
    return []
