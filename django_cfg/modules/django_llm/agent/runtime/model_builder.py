"""Turn a use-case into a ready pydantic-ai ``Model`` with a fallback chain.

The agent plane needs a ``pydantic_ai.models.Model`` — the transport library
(`django_cfg.modules.django_llm` root) returns ``(text, model_id)`` and runs no tool loop, so
the two layers stay separate and this is the seam between them. This module owns the
*machinery*: reading the provider/key/endpoint from `django_cfg.modules.django_llm`, building an
``OpenAIChatModel`` per slug, and wrapping them in a ``FallbackModel`` with the
right fall-over predicate.

It owns none of the *policy*. Which slug is primary and which are fallbacks for a
given use case is the host's — a CRM tier map, a django-cfg default, whatever — and
arrives through the `AgentConfig` seam (`agent/protocols.py`). A per-run override
(one project pinning its own model) arrives the same way, as an optional pair the
caller resolves before calling in.

## Why the fall-over predicate is not the library default

``FallbackModel`` defaults to ``fallback_on=(ModelAPIError,)`` — a 5xx or a timeout.
But a 200 whose body is not the JSON the SDK expects is raised as
``UnexpectedModelBehavior``, a **sibling** of ``ModelAPIError`` under
``AgentRunError``, not a child. So a naive fallback chain never fires for it: the
provider hands back a garbage body, the run dies, and the fallback model sits idle.

That single gap once made an e2e suite unmeasurable — failure counts tracked
provider errors nearly 1:1, and a good change looked like a regression because its
run simply drew more bad bodies. A run is only worth reading when the transport is
not the variable.

``UnexpectedModelBehavior`` is too broad to retry wholesale: it is also the parent
of ``ContentFilterError`` (the model *refused* — a real signal) and
``IncompleteToolCall`` (a real bug in the tool surface). Falling over on those would
paper over the exact failures a suite exists to catch. So the predicate matches the
malformed-body case and nothing else.
"""

from __future__ import annotations

import logging
import math
from contextlib import asynccontextmanager
from decimal import Decimal
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from openai import OpenAI

    from django_cfg.models.django.chat import ChatProviderConfig
    from django_cfg.modules.django_llm.agent.runtime.bounded_model import BoundedAttempt

from pydantic_ai.exceptions import ModelAPIError, ModelHTTPError, UnexpectedModelBehavior
from pydantic_ai.models import Model
from pydantic_ai.models.fallback import FallbackModel
from pydantic_ai.models.openai import OpenAIChatModel, OpenAIStreamedResponse
from pydantic_ai.providers.openai import OpenAIProvider

from django_cfg.modules.django_llm import money
from django_cfg.modules.django_llm.agent.runtime.errors import describe
from django_cfg.modules.django_llm.agent.runtime.booking import book_request
from django_cfg.modules.django_llm.agent.runtime.cost import PriceTable
from django_cfg.modules.django_llm.governance import check_paused, scoped_purpose

logger = logging.getLogger(__name__)


class _PricedStream(OpenAIStreamedResponse):
    """A stream whose usage carries its cost. ``cost_of`` is set by the model that opened it."""

    cost_of = None

    def _map_usage(self, response):
        usage = super()._map_usage(response)
        if self.cost_of is not None and response.usage is not None:
            usage.cost = self.cost_of(response.usage, usage)
        return usage


class PurposeGatedChatModel(OpenAIChatModel):
    """An ``OpenAIChatModel`` that checks the LLM purpose pause before EVERY model request.

    Not at construction: a model built once serves many runs, and the pause can be switched on between them. The
    check raises ``LLMPurposePaused`` from the model itself, before the SDK is called, so it surfaces as itself: an
    exception raised inside an httpx transport would reach the agent as a connection error (``ModelAPIError``), and
    ``FallbackModel`` would fall over to the next slug as if the model had failed. ``is_malformed_response`` does not
    match it, so a fallback chain stops here.

    Purpose: the innermost ``llm_purpose`` scope where the request runs, else the one bound here (``"chat"`` for chat
    turns, titles and attachment reads), else ``"default"``.

    ``prices`` (a connection with ``base_url``): each request's ``usage.cost`` is what the provider reported, else this
    table's estimate, and no price is ever looked up in the catalogue.
    """

    def __init__(self, *args, llm_purpose: str | None = None, slug: str = "", prices: PriceTable | None = None, **kwargs):
        self._llm_purpose = llm_purpose
        self._prices = prices
        self._slug = slug  # as the catalogue names it: api.openai.com is asked for "gpt-4o-mini", the price stands under "openai/gpt-4o-mini"
        super().__init__(*args, **kwargs)

    def _check_purpose(self) -> str:
        from django_cfg.modules.django_llm.catalog.lifecycle import ensure_active_models

        ensure_active_models((self.model_name,))
        return check_paused(scoped_purpose() or self._llm_purpose)

    def _book(self, purpose: str, usage) -> None:
        """One finished request in the spend ledger (the paid chat path settles in its own)."""
        book_request(purpose, self._slug or self.model_name, usage, catalogue=self._prices is None)

    def _cost_of(self, raw: Any, usage: Any) -> Decimal | None:
        said = getattr(raw, "cost", None)  # OpenRouter's own field, in USD
        if type(said) in (int, float) and math.isfinite(said) and said >= 0:
            return Decimal(str(said))
        cost = self._prices.estimate(usage.input_tokens, usage.output_tokens, self._slug or self.model_name)
        return None if cost is None else Decimal(str(cost))

    def _map_usage(self, response):
        usage = super()._map_usage(response)
        if self._prices is not None and response.usage is not None:
            usage.cost = self._cost_of(response.usage, usage)
        return usage

    @property
    def streamed_response_cls(self):
        return super().streamed_response_cls if self._prices is None else _PricedStream

    async def request(self, messages, model_settings, model_request_parameters):
        purpose = self._check_purpose()
        try:
            response = await super().request(messages, model_settings, model_request_parameters)
        except ModelHTTPError:  # refused by the provider: nothing was made, nothing is owed
            raise
        except BaseException:  # cut off: it may have cost something
            self._book(purpose, None)
            raise
        self._book(purpose, response.usage)
        return response

    @asynccontextmanager
    async def request_stream(self, messages, model_settings, model_request_parameters, run_context=None):
        purpose = self._check_purpose()
        response = None
        try:
            async with super().request_stream(messages, model_settings, model_request_parameters, run_context=run_context) as response:
                if self._prices is not None:
                    response.cost_of = self._cost_of
                yield response
        except ModelHTTPError:
            if response is not None:
                self._book(purpose, response.usage)
            raise
        except BaseException:
            self._book(purpose, response.usage if response is not None else None)
            raise
        self._book(purpose, response.usage)


def is_malformed_response(exc: Exception) -> bool:
    """Should this failure fall over to the next model in the chain?

    True for upstream API errors (the library default) AND for the one
    ``UnexpectedModelBehavior`` shape that means "provider returned a garbage body"
    — matched narrowly, by exact type + message, so a refusal or a tool-call bug
    stays as loud as it was. See the module docstring for the full rationale.
    """
    if isinstance(exc, ModelAPIError):
        # upstream's default: 5xx, timeouts, connection resets. One WARNING per fall-over, naming the failed slug and
        # its status (never the body): a retired or unpaid primary is otherwise retried silently on every turn.
        logger.warning("[model_chain] model failed: %s", describe(exc))
        money.look_at(exc)  # the chain may still answer by another provider: the empty account is told of all the same
        return True
    if type(exc) is UnexpectedModelBehavior and "Invalid response from" in str(exc):  # exactly this — not its subclasses
        logger.warning("[model_chain] model failed: malformed response")
        return True
    return False


def resolve_provider(provider: "ChatProviderConfig | None" = None) -> tuple[str, str, str | None]:
    """Return ``(provider_name, api_key, base_url)`` from ``django_cfg.modules.django_llm``.

    An explicit connection uses its key and its endpoint exclusively: the provider's own, or the connection's ``base_url``.
    Without one, preference matches ``ProviderManager._determine_primary_provider``:
    OpenRouter first, then OpenAI.

    ``base_url`` is ``None`` only for stock OpenAI, where the SDK's own default is
    correct. It must NOT fall back to ``None`` when the OpenRouter key is missing
    while still sending the OpenRouter key — that silently points OpenRouter slugs
    at ``api.openai.com``.
    """
    # Import the transport from THIS package's own root, not through a host shim.
    # `django_cfg.modules.django_llm` was cmdop's sandbox/djangocfg switch — a host module that
    # does not exist in django-cfg, so reaching for it broke the harness there. The
    # transport root (`django_cfg.modules.django_llm` → `django_cfg.modules.django_llm` under the
    # sync's rewrite) is the portable path, and both symbols are on its public surface.
    from django_cfg.modules.django_llm import get_api_keys, PROVIDER_BASE_URLS

    urls = PROVIDER_BASE_URLS
    if provider is not None:
        from django_cfg.models.django.chat import ChatProviderConfig

        if not isinstance(provider, ChatProviderConfig):
            raise TypeError("provider must be ChatProviderConfig or None")
        from django_cfg.modules.django_llm._integration import _check_explicit_provider_environment

        _check_explicit_provider_environment()
        # No lookup of ambient credentials on this branch, even when the key
        # is rejected by the remote API. All model fallbacks use this object.
        # A supplied key must not follow the OpenAI SDK's OPENAI_BASE_URL
        # fallback: an ambient endpoint belongs to the legacy connection.
        base_url = provider.base_url or ("https://api.openai.com/v1" if provider.name == "openai" else urls[provider.name])
        return provider.name, provider.api_key.get_secret_value(), base_url

    keys = get_api_keys()

    for name in ("openrouter", "openai"):
        key = keys.get(name)
        if key:
            base_url = None if name == "openai" else urls[name]
            return name, str(key), base_url

    logger.error(
        "[model_builder] no LLM provider key found — checked %s via "
        "django_cfg.modules.django_llm.get_api_keys(). The agent will fail on first call.",
        ", ".join(urls),
    )
    return "openrouter", "api-key-not-set", urls["openrouter"]


def connection_client(provider: "ChatProviderConfig") -> "OpenAI":
    """A blocking SDK client on an explicit connection, for what is not a chat request (speech). The caller closes it."""
    import httpx
    from openai import OpenAI

    _, key, base_url = resolve_provider(provider)
    http = httpx.Client(proxy=provider.effective_proxy(), trust_env=False, follow_redirects=False)
    return OpenAI(api_key=key, base_url=base_url, http_client=http)


def build_chat_model(
    model_name: str,
    *,
    provider: "ChatProviderConfig | None" = None,
    provider_prefs: "ProviderPolicy | dict | None" = None,
    extra_body: dict | None = None,
    paid_attempt: "BoundedAttempt | None" = None,
    purpose: str | None = None,
    prices: PriceTable | None = None,
) -> OpenAIChatModel:
    """Build one chat model on an explicit connection or the legacy global provider.

    ``purpose`` is the LLM purpose its requests run under when no ``llm_purpose`` scope is set where they run; every
    request checks the pause (``PurposeGatedChatModel``). The paid model carries its attempt's purpose.

    ``provider_prefs`` and ``extra_body`` mean what they mean on the transport
    router: OpenRouter's ``provider`` object (e.g. ``data_collection:
    deny``, ``zdr``) merged into ``extra_body``, sent on every request of every
    run. Without them an agent routes wherever OpenRouter likes, which is not
    acceptable for private text.

    ``prices`` is read only on a connection with ``base_url``, where nobody looks prices up.
    """
    from django_cfg.modules.django_llm.catalog.lifecycle import ensure_active_models

    ensure_active_models((model_name,))
    if paid_attempt is not None:
        from django_cfg.modules.django_llm.agent.runtime.bounded_model import BoundedAttempt, PaidBoundaryError

        if (
            type(paid_attempt) is not BoundedAttempt or provider != paid_attempt.provider
            or model_name != paid_attempt.config.rate.model or provider_prefs is not None or extra_body is not None
        ):
            raise PaidBoundaryError("Paid model factory arguments differ from the admitted snapshot.")
        return paid_attempt.build_model()

    from django_cfg.modules.django_llm.routing.providers import ProviderPolicy

    provider_name, api_key, base_url = resolve_provider(provider)
    resolved_name = provider.model_name(model_name) if provider is not None else model_name
    if provider is None and provider_name == "openai" and resolved_name.startswith("openai/"):
        # Only an OpenAI key is configured: api.openai.com knows "gpt-4o-mini", not "openai/gpt-4o-mini".
        resolved_name = resolved_name[len("openai/"):]
    # Egress: an explicit connection uses its own proxy_url, else DjangoConfig.egress (effective_proxy); the legacy
    # global provider goes through the same helper as every other framework client (vault > egress > SDK default).
    proxy = provider.effective_proxy() if provider is not None else None
    legacy_client = None
    if provider is None:
        from django_cfg.core import egress

        legacy_client = egress.openai_http_client(
            provider_name, asynchronous=True)
    forwarded = provider is not None and provider.base_url is not None
    if proxy or provider is not None:
        import httpx
        from openai import AsyncOpenAI

        # An explicit connection goes through its own proxy or directly: this client replaces the SDK's ambient HTTP(S)_PROXY lookup for this
        # connection (the same client shape as the paid path in bounded_model.py). The SDK's own client would follow a redirect.
        client = httpx.AsyncClient(proxy=proxy, trust_env=False, follow_redirects=False, timeout=httpx.Timeout(600.0, connect=10.0))
        model_provider = OpenAIProvider(openai_client=AsyncOpenAI(api_key=api_key, base_url=base_url, http_client=client))
    elif legacy_client is not None:
        from openai import AsyncOpenAI

        model_provider = OpenAIProvider(
            openai_client=AsyncOpenAI(api_key=api_key, base_url=base_url, http_client=legacy_client))
    else:
        model_provider = OpenAIProvider(base_url=base_url, api_key=api_key)
    body = dict(extra_body or {})
    if provider_prefs:
        prefs = provider_prefs.to_dict() if isinstance(provider_prefs, ProviderPolicy) else dict(provider_prefs)
        body["provider"] = {**body.get("provider", {}), **prefs}
    settings = {"extra_body": body} if body else None
    return PurposeGatedChatModel(resolved_name, provider=model_provider, settings=settings, llm_purpose=purpose, slug=model_name,
                                 prices=(prices or PriceTable()) if forwarded else None)


def parse_fallbacks(raw: str) -> tuple[str, ...]:
    """Parse a comma-/semicolon-/whitespace-separated list of model slugs.

    Blank → empty tuple (the caller falls back to the config's own chain).
    """
    if not raw:
        return ()
    parts = [p.strip() for p in raw.replace(";", ",").split(",")]
    return tuple(p for p in parts if p)


def build_fallback_model(
    primary_name: str,
    fallback_names: tuple[str, ...],
    *,
    provider: "ChatProviderConfig | None" = None,
    provider_prefs: "ProviderPolicy | dict | None" = None,
    extra_body: dict | None = None,
    paid_attempt: "BoundedAttempt | None" = None,
    purpose: str | None = None,
    prices: PriceTable | None = None,
) -> Model:
    """Compose a ``FallbackModel`` (or a plain model if nothing distinct follows).

    The fallback chain retries the next slug on an upstream API error AND on a
    malformed response body — see ``is_malformed_response`` for why the latter must
    be said explicitly. ``provider_prefs`` / ``extra_body`` go to EVERY model in
    the chain: a privacy constraint that held only for the primary would end at
    the first fallback.
    """
    if paid_attempt is not None:
        if fallback_names:
            from django_cfg.modules.django_llm.agent.runtime.bounded_model import PaidBoundaryError

            raise PaidBoundaryError("Paid chat does not admit a fallback model chain.")
        return build_chat_model(
            primary_name, provider=provider, provider_prefs=provider_prefs,
            extra_body=extra_body, paid_attempt=paid_attempt,
        )
    if provider is not None:
        # Validate the whole chain first: a mismatched fallback must fail
        # before even the primary client is built.
        for name in (primary_name, *fallback_names):
            if name:
                provider.model_name(name)
    kw = {"provider": provider, "provider_prefs": provider_prefs, "extra_body": extra_body, "purpose": purpose, "prices": prices}
    primary = build_chat_model(primary_name, **kw)
    fallbacks = tuple(
        build_chat_model(name, **kw)
        for name in fallback_names
        if name and name != primary_name
    )
    if not fallbacks:
        return primary
    return FallbackModel(primary, *fallbacks, fallback_on=is_malformed_response)


def resolve_model(
    config,
    use_case: str,
    *,
    primary_override: str | None = None,
    fallbacks_override: tuple[str, ...] = (),
) -> Model:
    """Resolve a use-case to a ``Model``, letting a host override the slugs.

    Args:
        config: satisfies `AgentConfig` — ``resolve_primary(use_case)`` and
            ``resolve_fallbacks(use_case)`` supply the host's tier defaults.
        use_case: the key the config maps (e.g. ``"admin_chat"``).
        primary_override: a per-run primary that wins over the tier default —
            e.g. a single project pinning its own model. Blank/None → use the config.
        fallbacks_override: per-run fallbacks that win over the tier chain. Empty →
            use the config.

    An override wins so an operator tuning one project need not know about tiers.
    """
    primary_name = primary_override or config.resolve_primary(use_case)
    fallback_names = tuple(fallbacks_override) or tuple(config.resolve_fallbacks(use_case))
    return build_fallback_model(primary_name, fallback_names)
