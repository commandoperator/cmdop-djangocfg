"""Build outbound HTTP clients through ``DjangoConfig.egress`` (see models/infrastructure/egress.py).

One place, so a new client cannot forget the proxy; ``tests/core/test_egress_guard.py`` fails when a module under
``django_cfg`` opens an HTTP client without these helpers. SDKs that own their HTTP (Telegram, Stripe, S3) take the
proxy through ``telegram_proxy`` / ``stripe_kwargs`` / ``boto_proxies``. SMTP is not HTTP and cannot use a CONNECT
proxy: an SMTP host must be reachable directly (or use the HTTP e-mail gateway). Precedence for an LLM provider: the Agent Vault
credential proxy (``LLM_VAULT_PROXY_URL``, providers/vault_proxy.py) when it routes that provider, else the egress
proxy, else unchanged behaviour. With an egress configured, ambient proxy variables are never read.
"""

from __future__ import annotations

from typing import Any, Optional


def config():
    """The active ``EgressConfig`` or None (no config loaded, or no egress set)."""
    try:
        from django_cfg.core.state.registry import get_current_config

        current = get_current_config()
    except Exception:  # noqa: BLE001 - a client built outside a configured process stays direct
        return None
    return getattr(current, "egress", None) if current is not None else None


def proxy_for(url: Optional[str] = None) -> Optional[str]:
    egress = config()
    return egress.proxy_for(url) if egress is not None else None


def _vault(provider: Optional[str]) -> dict:
    if not provider:
        return {}
    from django_cfg.modules.django_llm.providers.vault_proxy import vault_httpx_kwargs

    return vault_httpx_kwargs(provider)


def httpx_kwargs(url: Optional[str] = None, *, provider: Optional[str] = None) -> dict:
    """Keyword arguments for ``httpx.Client``/``AsyncClient``: ``proxy`` (+ ``verify`` for the vault), ``trust_env``."""
    vault = _vault(provider)
    if vault:
        return {**vault, "trust_env": False}
    proxy = proxy_for(url)
    if proxy:
        return {"proxy": proxy, "trust_env": False}
    if config() is not None:
        return {"trust_env": False}  # internal destination under a configured egress: direct, never ambient
    return {}


def transport_kwargs(url: Optional[str] = None) -> dict:
    """Keyword arguments for ``httpx.(Async)HTTPTransport`` (a client that builds its own guarded transport)."""
    proxy = proxy_for(url)
    return {"proxy": proxy} if proxy else {}


def openai_http_client(provider: str, *, asynchronous: bool = False) -> Any:
    """An OpenAI-SDK HTTP client for a provider, or None for the SDK default."""
    from django_cfg.modules.django_llm.providers.vault_proxy import vault_http_client

    client = vault_http_client(provider, asynchronous=asynchronous)
    if client is not None:
        return client
    proxy = proxy_for(_PROVIDER_URLS.get(provider))
    if not proxy:
        return None
    from openai import DefaultAsyncHttpxClient, DefaultHttpxClient

    cls = DefaultAsyncHttpxClient if asynchronous else DefaultHttpxClient
    return cls(proxy=proxy, trust_env=False)


_PROVIDER_URLS = {"openrouter": "https://openrouter.ai/api/v1", "openai": "https://api.openai.com/v1"}


def requests_session(session: Any = None, url: Optional[str] = None) -> Any:
    """A ``requests.Session`` routed through the egress (created when not given)."""
    import requests

    session = session if session is not None else requests.Session()
    proxy = proxy_for(url)
    if proxy:
        session.trust_env = False
        session.proxies = {"http": proxy, "https": proxy}
    elif config() is not None:
        session.trust_env = False
    return session


def requests_kwargs(url: str) -> dict:
    """Keyword arguments for one ``requests.get/post`` call."""
    proxy = proxy_for(url)
    return {"proxies": {"http": proxy, "https": proxy}} if proxy else {}


def urlopen(request: Any, *, timeout: float):
    """``urllib.request.urlopen`` through the egress."""
    import urllib.request

    url = request.full_url if hasattr(request, "full_url") else str(request)
    proxy = proxy_for(url)
    if proxy:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({"http": proxy, "https": proxy}))
        return opener.open(request, timeout=timeout)
    if config() is not None:
        return urllib.request.build_opener(urllib.request.ProxyHandler({})).open(request, timeout=timeout)
    return urllib.request.urlopen(request, timeout=timeout)  # noqa: S310 - callers pass fixed https URLs


def telegram_proxy() -> str | None:
    """The proxy for the Bot API. Without a configured egress: the environment's ``HTTPS_PROXY`` and ``NO_PROXY``."""
    host = "api.telegram.org"
    if config() is not None:
        return proxy_for(f"https://{host}/")
    # The `_environment` variants: plain `getproxies()` asks macOS frameworks, which can crash a forked child.
    from urllib.request import getproxies_environment, proxy_bypass_environment

    return None if proxy_bypass_environment(host) else getproxies_environment().get("https")


def stripe_kwargs() -> dict:
    """Keyword arguments for ``stripe.StripeClient``."""
    proxy = proxy_for("https://api.stripe.com/")
    return {"proxy": proxy} if proxy else {}


def boto_proxies(endpoint_url: Optional[str]) -> dict:
    """``botocore.config.Config(proxies=...)`` for an S3 endpoint (AWS when none is named)."""
    proxy = proxy_for(endpoint_url or "https://s3.amazonaws.com/")
    return {"http": proxy, "https": proxy} if proxy else {}


def aiohttp_kwargs(url: str) -> dict:
    """Keyword arguments for one aiohttp request (sessions keep ``trust_env=False``, aiohttp's default)."""
    proxy = proxy_for(url)
    return {"proxy": proxy} if proxy else {}


__all__ = ["aiohttp_kwargs", "boto_proxies", "config", "httpx_kwargs", "openai_http_client",
           "proxy_for", "requests_kwargs", "requests_session", "stripe_kwargs", "telegram_proxy", "transport_kwargs", "urlopen"]
