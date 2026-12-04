"""The ready chat API at /cfg/chat/: the kit over the app's service."""

from django.core.exceptions import ImproperlyConfigured
from django.utils.module_loading import import_string
from rest_framework.authentication import BaseAuthentication

from django_cfg.apps.tools.chat import vectors
from django_cfg.apps.tools.chat.service import get_service
from django_cfg.apps.tools.chat.settings import chat_config
from django_cfg.models.django.chat import ChatConfig
from django_cfg.modules.django_llm.agent.chat.api import urls

app_name = "cfg_chat"


def build_urlpatterns(config: ChatConfig):
    """An explicit allowlist replaces, never extends, global DRF authentication."""
    classes = None
    if config.authentication_classes is not None:
        classes = []
        for path in config.authentication_classes:
            try:
                cls = import_string(path)
            except (ImportError, ValueError) as exc:
                raise ImproperlyConfigured("Invalid ChatConfig authentication class.") from exc
            if not isinstance(cls, type) or not issubclass(cls, BaseAuthentication):
                raise ImproperlyConfigured("ChatConfig authentication classes must be DRF authenticators.")
            classes.append(cls)
        if not classes:
            raise ImproperlyConfigured("ChatConfig authentication classes cannot be empty.")

    return urls(
        get_service(),
        operation_id_prefix="chat",
        tag="chat",
        default_kind=config.default_kind,
        authentication_classes=classes,
        search=vectors.search if config.vectors else None,
    )


urlpatterns = build_urlpatterns(chat_config())
