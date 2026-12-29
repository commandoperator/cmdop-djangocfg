"""
Configuration builder for LLM providers.

Builds provider-specific configurations and headers.
"""

import logging
from collections.abc import Mapping
from typing import Any, Dict, Optional

from ..catalog.defaults import TEXT_MODEL

logger = logging.getLogger(__name__)


PROVIDER_BASE_URLS: Dict[str, str] = {
    "openrouter": "https://openrouter.ai/api/v1",
    "openai": "https://api.openai.com/v1",
}
"""Provider -> OpenAI-compatible base URL. The single source of truth.

``ProviderManager`` builds its clients from this, ``get_provider_config`` returns
it, and callers outside this module (the CRM chat agent needs a base URL to hand
pydantic-ai) read it rather than hardcoding a URL of their own. The string was
previously repeated in both places here plus every consumer.

A provider absent from this map has no OpenAI-compatible endpoint and cannot be
served by ``OpenAI(base_url=...)``.
"""


def openrouter_identity(config: Optional[Any] = None) -> tuple[str, str]:
    """``(X-Title, HTTP-Referer)`` OpenRouter shows for this project.

    The title is the deployment's ``project_name`` (the ops identity, which is
    what a bill is read against), the referer its ``site_url``. Without a
    configured project the title is a neutral ``"Project"`` and the referer is
    empty: this package must not announce another product's name or domain.
    """
    if config is None:
        from django_cfg.core.state import get_current_config

        config = get_current_config()
    title = getattr(config, "project_name", "") or "Project"
    return title, getattr(config, "site_url", "") or ""


class ConfigBuilder:
    """Builds configuration for LLM providers."""

    @staticmethod
    def get_openrouter_headers(config: Optional[Any] = None) -> Dict[str, str]:
        """
        Build headers for OpenRouter API.

        Args:
            config: Optional host configuration object.

        Returns:
            Dictionary of headers for OpenRouter
        """
        title, referer = openrouter_identity(config)
        headers = {"X-Title": title}
        if referer:
            headers["HTTP-Referer"] = referer

        return headers

    @staticmethod
    def get_provider_config(
        provider: str,
        config: Optional[Any] = None
    ) -> Dict[str, Any]:
        """
        Get full provider configuration.

        Args:
            provider: Provider name ("openai" or "openrouter")
            config: Optional host configuration object.

        Returns:
            Provider configuration dictionary

        Raises:
            ValueError: If provider is not supported
        """
        base_configs = {
            name: {
                "base_url": url,
                "headers": (
                    ConfigBuilder.get_openrouter_headers(config)
                    if name == "openrouter"
                    else {}
                ),
            }
            for name, url in PROVIDER_BASE_URLS.items()
        }

        if provider not in base_configs:
            raise ValueError(f"Unsupported provider: {provider}")

        provider_config = base_configs[provider].copy()
        provider_config["headers"] = dict(provider_config["headers"])

        # Custom headers from a host config whose `llm` section carries them.
        # `DjangoConfig.llm` (LLMGovernanceConfig) has no `custom_headers`, so
        # it is read only when the attribute exists and holds a mapping. (This
        # used to test the provider dict itself, shadowing `config`, so it
        # never applied.)
        custom_headers = getattr(getattr(config, "llm", None), "custom_headers", None)
        if isinstance(custom_headers, Mapping):
            provider_config["headers"].update({str(k): str(v) for k, v in custom_headers.items()})

        return provider_config

    @staticmethod
    def get_default_model(provider: str) -> str:
        """
        Get default model for provider.

        Args:
            provider: Provider name

        Returns:
            Default model ID
        """
        default_models = {
            "openrouter": TEXT_MODEL,
            "openai": TEXT_MODEL.removeprefix("openai/"),
        }
        return default_models.get(provider, TEXT_MODEL)
