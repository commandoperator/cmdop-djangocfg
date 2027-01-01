"""The ready chat API at /cfg/chat/: the kit over the app's service."""

from django.core.exceptions import ImproperlyConfigured
from django.utils.module_loading import import_string
from rest_framework.authentication import BaseAuthentication

from django_cfg.apps.tools.chat import vectors
from django_cfg.apps.tools.chat.handoff import get_desk, get_request_desk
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
    if config.admit is not None:
        try:
            admit = import_string(config.admit)
        except (ImportError, ValueError) as exc:
            raise ImproperlyConfigured("ChatConfig.admit cannot be imported.") from exc
        if not callable(admit):
            raise ImproperlyConfigured("ChatConfig.admit must be a function (actor, thread, now).")

    return urls(
        get_service(),
        operation_id_prefix="chat",
        tag="chat",
        default_kind=config.default_kind,
        authentication_classes=classes,
        search=vectors.search if config.vectors else None,
        actor_of=signed_in_actor,
        handoff=get_desk() if config.handoff is not None and config.handoff.offer else None,
        requests=get_request_desk(),
        ip_of=client_bucket,
        request_ip_of=request_bucket,
        dictation=config.dictation if isinstance(config.dictation, bool) else config.dictation.policy(),
        **public_mount(config),
    )


def public_mount(config: ChatConfig) -> dict:
    """What `audience='public'` adds to the mount: visitor tokens and the kinds a visitor may start."""
    if config.audience != "public":
        return {}
    from django_cfg.modules.django_llm.agent.chat.visitors import VisitorTokens

    return {
        "visitors": VisitorTokens(max_age_s=config.visitor_token_days * 86400),
        "public_kinds": list(config.public_kinds),
    }


def signed_in_actor(request):
    """The ready app's actor: the signed-in user or, on a public mount, the visitor of the `X-Visitor-Token` header; with the
    request's site fixed now (`KindScope.site`) and the client IP hashed for the per-IP counter."""
    from django_cfg.core.site import site_key
    from django_cfg.modules.django_llm.agent.chat.actor import request_actor

    try:
        site = site_key(request) or ""
    except Exception:  # noqa: BLE001 - a project without a site registry is one site
        site = ""
    mount = public_mount(chat_config())
    return request_actor(request, visitors=mount.get("visitors"), ip_of=client_bucket, site=site)


def client_bucket(request) -> str:
    """The client address the per-IP caps count: the address `core.edge` trusts (forwarded headers only from configured
    proxies), with an IPv6 address widened to its /64 (one household or host can hold a whole /64). "" when unknown."""
    from django_cfg.core.edge import get_client_ip

    return _ip_bucket(get_client_ip(request))


def request_bucket(request) -> str:
    """Attribute a submitted card like a visitor-aware form. Chat spend stays on the edge client."""
    from django_cfg.core.edge import get_visitor_ip

    return _ip_bucket(get_visitor_ip(request))


def _ip_bucket(raw: str) -> str:
    import ipaddress

    try:
        address = ipaddress.ip_address(raw or "")
    except ValueError:
        return ""
    if address.version == 6:
        if address.ipv4_mapped is not None:
            return str(address.ipv4_mapped)
        return str(ipaddress.ip_network(f"{address}/64", strict=False))
    return str(address)


urlpatterns = build_urlpatterns(chat_config())
