"""
Chat request handler for LLM client.

Handles chat completion requests with caching and response building.
"""

import logging
import threading
import time
from typing import TYPE_CHECKING, Dict, List, Optional

from ..core.types import ChatCompletionResponse
from ..governance import admit
from ..catalog.defaults import TEXT_NEEDS
from ..providers import ConfigBuilder
from ..providers.reasoning import is_reasoning_model, openai_effort, with_needs
from ..structured.response_format import ResponseFormat, build_response_format

if TYPE_CHECKING:
    from ..providers import ProviderManager
    from .response_builder import ResponseBuilder
    from .stats import StatsManager
    from ..storage.cache_manager import RequestCacheManager

logger = logging.getLogger(__name__)


class ChatRequestHandler:
    """Handles chat completion requests with caching."""

    def __init__(
        self,
        provider_manager: 'ProviderManager',
        cache_manager: 'RequestCacheManager',
        stats_manager: 'StatsManager',
        response_builder: 'ResponseBuilder',
        tokenizer
    ):
        """
        Initialize chat request handler.

        Args:
            provider_manager: Provider manager instance
            cache_manager: Cache manager instance
            stats_manager: Stats manager instance
            response_builder: Response builder instance
            tokenizer: Tokenizer instance
        """
        self.provider_manager = provider_manager
        self.cache_manager = cache_manager
        self.stats_manager = stats_manager
        self.response_builder = response_builder
        self.tokenizer = tokenizer

    def chat_completion(
        self,
        messages: List[Dict[str, str]],
        model: Optional[str] = None,
        max_tokens: Optional[int] = None,
        temperature: Optional[float] = None,
        response_format: Optional[ResponseFormat] = None,
        provider: Optional[str] = None,
        *,
        purpose: Optional[str] = None,
        **kwargs
    ) -> ChatCompletionResponse:
        """
        Execute chat completion with caching.

        Args:
            messages: List of chat messages
            model: Model to use
            max_tokens: Maximum tokens
            temperature: Temperature for generation
            response_format: ``"json_object"``, a ready API dict, or a
                Pydantic model class for strict provider-enforced output
            provider: Serve this ONE call from this provider, instead of the
                client's ``primary_provider``. Per-call and stateless — nothing
                on the client is mutated — so concurrent callers may each pick a
                different provider on the same ``LLMClient`` (``LLMRouter``
                relies on this: the provider is a property of the MODEL, and one
                chain can span providers). Silently ignored if the provider has
                no key configured — we fall back to the primary rather than hard-
                fail a call the primary could well serve.
            purpose: Who the call is for (``governance``); ``None`` keeps the
                innermost ``llm_purpose`` scope. Not part of the cache key and
                never sent to the provider.
            **kwargs: Additional parameters

        Returns:
            Chat completion response

        Raises:
            RuntimeError: If client is not initialized or request fails
        """
        from ..catalog.lifecycle import ensure_active_models

        if model is not None:
            ensure_active_models((model,))
        # Normalize once (str / dict / Pydantic model -> API dict) so the
        # cache key and the API call see one stable, serializable value.
        response_format = build_response_format(response_format)

        # Resolve the provider for THIS call. An explicit `provider` (from the
        # model's catalog entry) wins when its key is configured; otherwise the
        # client's primary. get_client() (not primary_client) so a provider's
        # key pool round-robins per call — concurrent legs ride distinct keys.
        if provider and self.provider_manager.has_provider(provider):
            client = self.provider_manager.get_client(provider)
        else:
            if provider:
                logger.warning(
                    "Provider %r requested for model %r but no key is configured; "
                    "falling back to primary provider %r",
                    provider, model, self.provider_manager.primary_provider,
                )
            provider = self.provider_manager.primary_provider
            client = self.provider_manager.get_client()

        if not client:
            raise RuntimeError("OpenAI client not initialized")

        # Use default model if needed
        if model is None:
            model = ConfigBuilder.get_default_model(provider)
            # Nobody chose the model, so nobody left room for its thinking in `max_tokens`.
            kwargs["extra_body"] = with_needs(TEXT_NEEDS, kwargs.get("extra_body"))
        ensure_active_models((model,))

        # An `openai/`-prefixed bypass used to sit here for a provider that
        # could not serve those slugs. It was replaced on 2026-09-02 and is not
        # an `LLMProvider` member any more, so the branch could never be taken.
        # Removed 2026-09-14. Every remaining provider — openai, openrouter —
        # handles `openai/` slugs itself.

        # Prepare API model (remove prefix for OpenAI)
        api_model = self._prepare_api_model(model, provider)

        # Check cache
        cached_response = self.cache_manager.get_cached_chat(
            messages, model, max_tokens, temperature, response_format, **kwargs
        )
        if cached_response:
            self.stats_manager.record_cache_hit()
            return cached_response

        # Admission after the cache lookup: a cache hit spends nothing, so a
        # paused purpose still gets it. A miss is refused here, before the
        # tokenizer and the provider call (LLMPurposePaused).
        admission = admit(purpose)

        self.stats_manager.record_cache_miss()
        self.stats_manager.record_request()

        # Estimate tokens
        estimated_tokens = self.tokenizer.count_messages_tokens(messages, model)
        logger.debug(f"Estimated input tokens: {estimated_tokens}")

        # Make API call
        start_time = time.time()
        try:
            try:
                api_response = self._make_api_call(
                    client, api_model, messages, max_tokens, temperature,
                    response_format, provider=provider, **kwargs
                )
            except Exception as exc:
                fallback = self._openai_fallback(model, provider, exc, kwargs.get("extra_body"))
                if fallback is None:
                    raise
                provider, client, api_model = fallback
                api_response = self._make_api_call(
                    client, api_model, messages, max_tokens, temperature,
                    response_format, provider=provider, **kwargs
                )
            processing_time = time.time() - start_time

            # Build response object
            completion_response = self.response_builder.build_chat_response(
                api_response, model, provider, response_format, processing_time
            )

            # Cache response
            self.cache_manager.cache_chat_response(
                completion_response, messages, model, max_tokens, temperature, response_format, **kwargs
            )

            # Update stats
            self.stats_manager.record_success(
                tokens=completion_response.tokens_used,
                cost=completion_response.cost_usd,
                model=model,
                provider=provider
            )
            provider_cost = _usage_cost(api_response)
            if provider_cost is not None:
                admission.settle(provider_cost, "provider")
            elif completion_response.cost_usd:
                admission.settle(completion_response.cost_usd, "estimate")
            else:
                # No usage.cost (OpenAI direct) and no catalogue price: an unpriced call, never a $0 one -- a 0
                # would let the purpose run past its daily budget unseen.
                admission.settle(None)

            return completion_response

        except Exception as e:
            self.stats_manager.record_failure()
            logger.error(f"Chat completion failed: {e}")
            raise

    def _openai_fallback(self, model, provider, exc, caller_extra_body):
        """``(provider, client, api_model)`` to retry an ``openai/*`` call on OpenAI directly, or ``None``.

        Only when OpenRouter refused for the ACCOUNT's credits (402, ``limit_source`` ``openrouter_credits``) and an
        OpenAI key is configured. A per-key limit (403 ``openrouter_key_limit``) is an owner's cap on that key and is
        not bypassed; a caller that demands zero data retention or pins other providers is not sent to OpenAI.
        """
        if provider != "openrouter" or not (model or "").startswith("openai/"):
            return None
        if not self.provider_manager.has_provider("openai") or not openrouter_credits_exhausted(exc):
            return None
        prefs = (caller_extra_body or {}).get("provider") if isinstance(caller_extra_body, dict) else None
        if isinstance(prefs, dict):
            only = prefs.get("only")
            if prefs.get("zdr") or (only and "openai" not in [str(x).lower() for x in only]):
                return None
        _warn_fallback_once(model)
        return "openai", self.provider_manager.get_client("openai"), self._prepare_api_model(model, "openai")

    def _prepare_api_model(self, model: str, provider: str) -> str:
        """
        Prepare model name for API call.

        For OpenAI, remove provider prefix if present.

        Args:
            model: Model name
            provider: Provider name

        Returns:
            API-ready model name
        """
        api_model = model
        if provider == "openai" and model.startswith("openai/"):
            api_model = model.replace("openai/", "")
        return api_model

    @staticmethod
    def _strict_provider_routing(
        provider: Optional[str],
        response_format: Optional[dict],
        caller_extra_body: Optional[dict],
    ) -> Optional[dict]:
        """Build the ``extra_body`` for a strict-schema OpenRouter request.

        A ``json_schema`` request only enforces the schema if it reaches a
        provider that supports it. ``provider.require_parameters`` makes
        OpenRouter route exclusively to such a provider — never a silent
        downgrade to plain ``json_object``. A caller-supplied ``extra_body``
        is preserved and merged.
        """
        extra_body = dict(caller_extra_body or {})
        is_strict = (
            isinstance(response_format, dict)
            and response_format.get("type") == "json_schema"
        )
        if provider == "openrouter" and is_strict:
            prefs = dict(extra_body.get("provider") or {})
            prefs.setdefault("require_parameters", True)
            extra_body["provider"] = prefs
        return extra_body or None

    def _make_api_call(
        self,
        client,
        model: str,
        messages: List[Dict[str, str]],
        max_tokens: Optional[int],
        temperature: Optional[float],
        response_format: Optional[dict],
        provider: Optional[str] = None,
        **kwargs
    ):
        """
        Make actual API call.

        Args:
            client: OpenAI client
            model: Model to use
            messages: Chat messages
            max_tokens: Max tokens
            temperature: Temperature
            response_format: Normalized API response_format dict, or None
            provider: Resolved provider name (drives strict-schema routing)
            **kwargs: Additional parameters

        Returns:
            API response
        """
        params = {
            "model": model,
            "messages": messages,
            "stream": False
        }

        # Add optional parameters
        if max_tokens is not None:
            params["max_tokens"] = max_tokens
        if temperature is not None:
            params["temperature"] = temperature
        if response_format:
            params["response_format"] = response_format

        extra_body = self._strict_provider_routing(
            provider, response_format, kwargs.pop("extra_body", None)
        )
        if provider == "openai":
            extra_body = _openai_direct_params(params, extra_body)
        elif ((extra_body or {}).get("provider") or {}).get("require_parameters") and is_reasoning_model(model):
            # No endpoint of these models lists `temperature`: with `require_parameters` the router would find none.
            params.pop("temperature", None)
        if extra_body:
            params["extra_body"] = extra_body

        # Add any additional kwargs
        params.update(kwargs)

        logger.debug(f"Making chat completion request with model: {model}")
        return client.chat.completions.create(**params)


def _usage_cost(api_response) -> "float | None":
    """OpenRouter's ``usage.cost`` (USD, returned on every completion), or ``None`` (OpenAI, a stub)."""
    usage = getattr(api_response, "usage", None)
    if usage is None:
        return None
    try:
        data = usage.model_dump() if hasattr(usage, "model_dump") else dict(usage)
    except Exception:  # noqa: BLE001
        return None
    cost = data.get("cost")
    return cost if isinstance(cost, (int, float)) and not isinstance(cost, bool) else None


#: Request fields only OpenRouter understands; OpenAI direct rejects unknown body fields.
_OPENROUTER_ONLY = ("provider", "transforms", "models", "route", "plugins", "usage", "reasoning")

_fallback_warned = False
_fallback_lock = threading.Lock()


def openrouter_credits_exhausted(exc: BaseException) -> bool:
    """Whether ``exc`` is OpenRouter's 402 for an account out of credits (not a per-key limit, which is 403)."""
    if getattr(exc, "status_code", None) != 402:
        return False
    body = getattr(exc, "body", None)
    err = body.get("error", body) if isinstance(body, dict) else None
    meta = err.get("metadata") if isinstance(err, dict) else None
    source = meta.get("limit_source") if isinstance(meta, dict) else None
    if source is not None:
        return source == "openrouter_credits"
    return "credit" in str(exc).lower()


def _warn_fallback_once(model: str) -> None:
    """One WARNING per process for the 402 fallback, not one per call."""
    global _fallback_warned
    with _fallback_lock:
        if _fallback_warned:
            return
        _fallback_warned = True
    logger.warning(
        "OpenRouter is out of credits (402); openai/* models go to OpenAI directly with the configured OpenAI "
        "key (first: %s). Logged once per process.", model,
    )


def _openai_direct_params(params: dict, extra_body: "dict | None") -> "dict | None":
    """Shape a request for api.openai.com: no OpenRouter-only body fields, ``max_completion_tokens`` (the gpt-5
    family refuses ``max_tokens``), reasoning effort as ``reasoning_effort``, and no non-default temperature for the
    reasoning families that refuse it."""
    if "max_tokens" in params:
        params["max_completion_tokens"] = params.pop("max_tokens")
    model = str(params.get("model") or "")
    if model.startswith(("gpt-5", "o1", "o3", "o4")) and params.get("temperature") not in (None, 1, 1.0):
        params.pop("temperature")
    if not extra_body:
        return extra_body
    body = dict(extra_body)
    effort = openai_effort(model, body)
    if effort:
        params.setdefault("reasoning_effort", effort)
    for key in _OPENROUTER_ONLY:
        body.pop(key, None)
    return body or None
