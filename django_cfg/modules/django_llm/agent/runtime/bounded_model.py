"""The paid chat boundary: one approved model and bounded physical HTTP attempts.

The ledger claims an attempt before this object is constructed. This object
does not grant money. It fences every inference HTTP request, including any
SDK retry, and never discounts post-dispatch spend from an estimated token
count. Byte size and the reviewed provider context ceiling are different bounds.
"""

from __future__ import annotations

import hashlib
import inspect
import json
import math
import threading
from contextlib import asynccontextmanager
from decimal import ROUND_CEILING, Decimal
from pathlib import Path
from typing import Any, TYPE_CHECKING

import httpx
from pydantic_ai.models.openai import OpenAIChatModel

from django_cfg.models.django.chat_spend import ChatSpendConfig
from django_cfg.modules.django_llm.agent.runtime.cost import PriceTable
from django_cfg.modules.django_llm.agent.runtime.model_builder import PurposeGatedChatModel
from django_cfg.modules.django_llm.governance import check_paused, scoped_purpose

if TYPE_CHECKING:
    from django_cfg.models.django.chat import ChatProviderConfig
    from django_cfg.modules.django_llm.agent.chat.kind import ChatKind

_ALLOWED_SETTINGS = frozenset({
    "max_tokens", "temperature", "top_p", "seed", "stop_sequences",
    "presence_penalty", "frequency_penalty", "parallel_tool_calls", "timeout",
    "extra_body", "openai_service_tier",
})
_ALLOWED_BODY = frozenset({
    "model", "messages", "stream", "stream_options", "max_tokens",
    "max_completion_tokens", "tools", "tool_choice", "parallel_tool_calls",
    "temperature", "top_p", "presence_penalty", "frequency_penalty", "seed",
    "stop", "n", "provider", "service_tier",
})
_PRIVACY_OPTIONS = {
    "zdr": True, "data_collection": "deny",
    "require_parameters": True, "allow_fallbacks": False,
}


class PaidBoundaryError(ValueError):
    """An opted-in path cannot prove that its request fits the admitted bound."""


def _fail() -> None:
    # No model input, credentials or provider response content in exceptions.
    raise PaidBoundaryError("Paid chat request is outside its admitted bounds.")


def _privacy_settings(settings: Any, *, provider: str) -> dict[str, Any]:
    if settings is None:
        return {}
    if not isinstance(settings, dict):
        settings = dict(settings)
    if set(settings) - _ALLOWED_SETTINGS:
        _fail()
    if "openai_service_tier" in settings and settings["openai_service_tier"] != "default":
        _fail()
    if "timeout" in settings:
        value = settings["timeout"]
        if type(value) not in (float, int) or not math.isfinite(value) or not 0 < value <= 120:
            _fail()
    body = settings.get("extra_body")
    if body is None:
        return {}
    if type(body) is not dict or set(body) - {"provider"} or provider != "openrouter":
        _fail()
    preferences = body.get("provider", {})
    if type(preferences) is not dict or set(preferences) - set(_PRIVACY_OPTIONS):
        _fail()
    for key, value in preferences.items():
        required = _PRIVACY_OPTIONS[key]
        if type(value) is not type(required) or value != required:
            _fail()
    return dict(preferences)


def _local_knowledge(spec: Any) -> None:
    """Only the framework's local file/FTS implementations, never a protocol duck."""
    from django_cfg.modules.django_llm.agent.chat.knowledge import (
        DiskKnowledgeBase, Knowledge, ScopedKnowledgeBase, StubKnowledgeBase,
    )

    if spec is None or spec is False or spec is True or type(spec) is str or isinstance(spec, Path):
        return
    if type(spec) is Knowledge:
        _local_knowledge(spec.source)
        return
    if type(spec) is ScopedKnowledgeBase:
        _local_knowledge(spec.inner)
        return
    if type(spec) in (DiskKnowledgeBase, StubKnowledgeBase):
        return
    _fail()


def validate_paid_kind(
    config: ChatSpendConfig,
    provider: "ChatProviderConfig | None",
    kind: "ChatKind",
    chain: tuple[str, ...],
) -> None:
    """No network or user callbacks; call before reserving and again in the runner."""
    from django_cfg.models.django.chat import ChatProviderConfig

    if not isinstance(config, ChatSpendConfig) or type(provider) is not ChatProviderConfig:
        _fail()
    from django_cfg.modules.django_llm.catalog.lifecycle import ensure_active_models

    ensure_active_models((config.rate.model,))
    if provider.name != config.rate.provider or tuple(chain) != (config.rate.model,):
        _fail()
    provider.model_name(config.rate.model)
    if kind.attachments is not None or kind.capabilities is not None:
        _fail()
    # These hooks can start unrelated inference. The initial policy admits
    # the ordinary local tools/KB loop, not arbitrary run extensions.
    if kind.on_turn is not None or kind.after_tool is not None or kind.closing_payloads is not None:
        _fail()
    if type(kind.limits.request_limit) is not int or kind.limits.request_limit < 1:
        _fail()
    if type(kind.limits.max_tokens) is not int or kind.limits.max_tokens < 1:
        _fail()
    _privacy_settings(kind.limits.model_settings, provider=provider.name)
    # Native database KB is a specific immutable framework binding, not
    # an arbitrary local-looking protocol implementation or host resolver.
    # Old tool outputs must never bypass current collection membership.
    from django.apps import apps

    if apps.ready and apps.is_installed("django_cfg.apps.tools.knowledge"):
        from django_cfg.apps.tools.knowledge.service import NativeGroupKnowledgeBinding
        from django_cfg.apps.tools.knowledge import settings as kb_settings
        from django_cfg.modules.django_llm.agent.chat.knowledge import Caps

        if type(kind.knowledge) is NativeGroupKnowledgeBinding:
            if (kind.limits.replay_tool_calls_of != 0
                or kind.knowledge.caps != Caps()
                or not kb_settings.knowledge_config().enabled):
                _fail()
            return
    _local_knowledge(kind.knowledge)


def _json_value(value: Any) -> None:
    """Reject binary/URL/opaque tool content before the adapter can fetch it."""
    if value is None or type(value) in (str, int, bool):
        return
    if type(value) is float and math.isfinite(value):
        return
    if type(value) in (list, tuple):
        for child in value:
            _json_value(child)
        return
    if type(value) is dict and all(type(key) is str for key in value):
        for child in value.values():
            _json_value(child)
        return
    _fail()


def _text_messages(messages: Any, parameters: Any) -> None:
    from pydantic_ai.messages import (
        ModelRequest, ModelResponse, RetryPromptPart, SystemPromptPart,
        TextPart, ThinkingPart, ToolCallPart, ToolReturnPart, UserPromptPart,
    )

    if (
        getattr(parameters, "native_tools", None)
        or getattr(parameters, "builtin_tools", None)
        or getattr(parameters, "output_tools", None)
        or getattr(parameters, "allow_image_output", False)
        or getattr(parameters, "output_mode", "text") != "text"
        or getattr(parameters, "deferred_capability_ids", None)
        or getattr(parameters, "tool_visibility", None)
    ):
        _fail()
    for instruction in getattr(parameters, "instruction_parts", None) or ():
        if type(instruction.content) is not str:
            _fail()
    for message in messages:
        if type(message) not in (ModelRequest, ModelResponse):
            _fail()
        if getattr(message, "instructions", None) is not None and type(message.instructions) is not str:
            _fail()
        for part in message.parts:
            if type(part) in (SystemPromptPart, UserPromptPart, TextPart, ThinkingPart):
                if type(part.content) is not str:
                    _fail()
            elif type(part) in (ToolReturnPart, RetryPromptPart):
                _json_value(part.content)
            elif type(part) is ToolCallPart:
                _json_value(part.args)
            else:
                _fail()


def _unique_object(pairs: list[tuple[str, Any]]) -> dict:
    result: dict[str, Any] = {}
    for key, value in pairs:
        if key in result:
            _fail()
        result[key] = value
    return result


def _invalid_constant(value: str) -> None:
    _fail()


def _wire_price(price: Decimal) -> float:
    """JSON-number encoding never rounds the provider's price cap upward.

    Admission arithmetic remains Decimal/integer. This conversion is solely
    the wire format required by provider.max_price; the serialized value is
    checked again at the final transport boundary.
    """
    value = float(price)
    if not math.isfinite(value):
        _fail()
    while Decimal(str(value)) > price:
        value = math.nextafter(value, -math.inf)
    return value


class _BoundedChatModel(PurposeGatedChatModel):
    # The purpose pause is checked per request by PurposeGatedChatModel (raised as itself, before the SDK), and
    # again in `_GuardedTransport` before the dispatch count (a backstop: nothing is counted, nothing is sent).
    def __init__(self, *args, attempt: "BoundedAttempt", **kwargs):
        self._paid_attempt = attempt
        prices = PriceTable() if attempt.provider.base_url else None  # no catalogue behind a forwarder
        super().__init__(*args, llm_purpose=attempt.purpose, prices=prices, **kwargs)

    async def request(self, messages, model_settings, model_request_parameters):
        _text_messages(messages, model_request_parameters)
        settings = self._paid_attempt.settings(model_settings)
        return await super().request(messages, settings, model_request_parameters)

    @asynccontextmanager
    async def request_stream(self, messages, model_settings, model_request_parameters, run_context=None):
        _text_messages(messages, model_request_parameters)
        settings = self._paid_attempt.settings(model_settings)
        async with super().request_stream(messages, settings, model_request_parameters, run_context=run_context) as response:
            yield response


_RECEIPT_LINE_LIMIT = 1_000_000  # a usage line is small; a longer unterminated line spoils the receipt


class _Receipt:
    """What the provider itself reported for one physical request (OpenRouter `usage.cost`)."""

    __slots__ = ("status", "generation_id", "cost", "done", "spoiled")

    def __init__(self) -> None:
        self.status: int | None = None
        self.generation_id: str | None = None
        self.cost: Decimal | None = None
        self.done = False
        self.spoiled = False

    def complete(self) -> bool:
        return (self.status == 200 and self.done and not self.spoiled
                and self.cost is not None and bool(self.generation_id))


class _ReceiptTap(httpx.AsyncByteStream):
    """Passes the provider's stream through unchanged and reads its own charge on the way.

    OpenRouter sends `usage.cost` (credits, 1 credit = 1 USD) and the generation id in the
    last chunk before `[DONE]`, for every Chat Completions stream. Anything unexpected
    (an error chunk, two different charges, an over-long line) spoils the receipt, so the
    turn keeps its full hold.
    """

    def __init__(self, receipt: _Receipt, inner: Any):
        self._receipt, self._inner, self._buf, self._read = receipt, inner, b"", False

    async def __aiter__(self):
        # The SDK drains the stream again after [DONE]; only the first pass is the provider's
        # answer (an in-memory body would replay it whole).
        first, self._read = not self._read, True
        async for chunk in self._inner:
            if first:
                self._feed(chunk)
            yield chunk

    def _feed(self, chunk: bytes) -> None:
        if self._receipt.spoiled:
            return
        self._buf += chunk
        *lines, self._buf = self._buf.split(b"\n")
        if len(self._buf) > _RECEIPT_LINE_LIMIT:
            self._receipt.spoiled = True
            return
        for line in lines:
            self._line(line.strip())

    def _line(self, line: bytes) -> None:
        if not line.startswith(b"data:"):
            return
        data = line[5:].strip()
        receipt = self._receipt
        if data == b"[DONE]":
            receipt.done = True
            return
        if receipt.done:
            receipt.spoiled = True
            return
        try:
            chunk = json.loads(data, parse_float=Decimal, parse_constant=_invalid_constant)
        except (ValueError, UnicodeError):
            receipt.spoiled = True
            return
        if type(chunk) is not dict:
            return
        if "error" in chunk:
            receipt.spoiled = True
            return
        usage = chunk.get("usage")
        if usage is None:
            return
        cost, generation_id = (usage.get("cost") if type(usage) is dict else None), chunk.get("id")
        if (type(cost) not in (int, Decimal) or type(cost) is bool or not Decimal(cost).is_finite()
                or Decimal(cost) < 0 or type(generation_id) is not str or not 0 < len(generation_id) <= 100):
            receipt.spoiled = True
            return
        if receipt.cost is not None and (receipt.cost != Decimal(cost) or receipt.generation_id != generation_id):
            receipt.spoiled = True
            return
        receipt.cost, receipt.generation_id = Decimal(cost), generation_id

    async def aclose(self) -> None:
        await self._inner.aclose()


class _GuardedTransport(httpx.AsyncBaseTransport):
    def __init__(self, attempt: "BoundedAttempt", inner: httpx.AsyncBaseTransport):
        self._attempt, self._inner = attempt, inner

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        raw = await request.aread()  # materialize only; no network
        receipt = self._attempt._dispatch(request, raw)
        # The count advances before the first operation that could contact the
        # provider. Exceptions/timeouts from here are uncertain spend.
        response = await self._inner.handle_async_request(request)
        receipt.status = response.status_code
        if self._attempt.provider.name == "openrouter" and response.status_code == 200:
            response.stream = _ReceiptTap(receipt, response.stream)
        return response

    async def aclose(self) -> None:
        await self._inner.aclose()


class BoundedAttempt:
    """One durable-claimed turn, with a permanent local close fence.

    Ordinary host tools are explicitly reviewed non-inference callables. This
    contract is not a Python sandbox for arbitrary host code. Built-in local
    knowledge tools are admitted by their concrete implementation.
    """

    def __init__(self, config: ChatSpendConfig, provider: "ChatProviderConfig", *, purpose: str = "chat"):
        from django_cfg.models.django.chat import ChatProviderConfig

        if not isinstance(config, ChatSpendConfig) or type(provider) is not ChatProviderConfig:
            _fail()
        if provider.name != config.rate.provider:
            _fail()
        self.config = config
        self.provider = provider
        # The LLM purpose of this paid turn when no `llm_purpose` scope is set where its requests run.
        self.purpose = purpose
        self._model_name = provider.model_name(config.rate.model)
        official = "https://openrouter.ai/api/v1" if provider.name == "openrouter" else "https://api.openai.com/v1"
        self._endpoint = (provider.base_url or official) + "/chat/completions"
        self._fence = threading.Lock()
        self._dispatched_requests = 0
        self._receipts: list[_Receipt] = []
        self._closed = False
        self._model: _BoundedChatModel | None = None
        self._client: httpx.AsyncClient | None = None
        self._tool_names: frozenset[str] = frozenset()
        self._tools_set = False

    @property
    def dispatched_requests(self) -> int:
        return self._dispatched_requests

    @property
    def closed(self) -> bool:
        return self._closed

    def complete_charge(self) -> int | None:
        found = self.receipt()
        return None if found is None else found[0]

    def receipt(self) -> tuple[int, str] | None:
        """The provider's own charge for every physical request, or None.

        Only after close, only for OpenRouter (OpenAI direct reports no charge), and only when each
        dispatched request answered 200 and streamed to `[DONE]` with `usage.cost` and its
        generation id. Returns (micro-USD rounded up, receipt id). Estimates never settle.
        """
        with self._fence:
            if not self._closed or self.provider.name != "openrouter":
                return None
            receipts = list(self._receipts)
            if not receipts or len(receipts) != self._dispatched_requests:
                return None
        if not all(r.complete() for r in receipts):
            return None
        total = sum((r.cost for r in receipts), Decimal(0))
        micro = int((total * 1_000_000).to_integral_value(rounding=ROUND_CEILING))
        ids = [r.generation_id for r in receipts]
        receipt_id = ("openrouter:" + ids[0]) if len(ids) == 1 else (
            "openrouter:sha256:" + hashlib.sha256("\n".join(ids).encode()).hexdigest()[:48])
        return micro, receipt_id

    def approve_tools(self, tools: list[Any], *, knowledge_tools: list[Any] | None = None) -> None:
        if self._closed or self._dispatched_requests or self._tools_set:
            _fail()
        names: list[str] = []
        for tool in tools:
            # The first policy supports ordinary reviewed functions; custom
            # Tool wrappers/preparers can run extra paid work and are refused.
            if not inspect.isfunction(tool):
                _fail()
            identity = f"{tool.__module__}:{tool.__qualname__}"
            if identity not in self.config.tool_allowlist:
                _fail()
            names.append(tool.__name__)
        for tool in knowledge_tools or ():
            function = getattr(tool, "function", None)
            if getattr(function, "__module__", None) != "django_cfg.modules.django_llm.agent.chat.knowledge.tools":
                _fail()
            names.append(tool.name)
        if len(set(names)) != len(names):
            _fail()
        with self._fence:
            if self._closed or self._dispatched_requests or self._tools_set:
                _fail()
            self._tool_names = frozenset(names)
            self._tools_set = True

    def _provider_options(self) -> dict[str, Any]:
        rate = self.config.rate
        return {
            "allow_fallbacks": False,
            "require_parameters": True,
            "only": [rate.provider_endpoint],
            "max_price": {
                "prompt": _wire_price(rate.input_usd_per_million),
                "completion": _wire_price(rate.output_usd_per_million),
                "request": _wire_price(rate.request_usd),
            },
        }

    def settings(self, settings: Any) -> dict[str, Any]:
        if self._closed:
            _fail()
        preferences = _privacy_settings(settings, provider=self.provider.name)
        result = dict(settings or {})
        output = result.get("max_tokens", self.config.max_output_tokens)
        if type(output) is not int or output < 1:
            _fail()
        result["max_tokens"] = min(output, self.config.max_output_tokens)
        if self.provider.name == "openrouter":
            result["extra_body"] = {"provider": {**preferences, **self._provider_options()}}
        else:
            result.pop("extra_body", None)
            result["openai_service_tier"] = "default"
        return result

    def build_model(self) -> OpenAIChatModel:
        """Called only by the canonical model factory after the durable claim."""
        with self._fence:
            return self._build_model_locked()

    def _build_model_locked(self) -> OpenAIChatModel:
        if self._closed:
            _fail()
        if self._model is not None:
            return self._model
        from openai import AsyncOpenAI
        from pydantic_ai.profiles.openai import OpenAIModelProfile
        from pydantic_ai.providers.openai import OpenAIProvider
        from django_cfg.modules.django_llm.agent.runtime.model_builder import resolve_provider

        name, key, base_url = resolve_provider(self.provider)
        if name != self.config.rate.provider:
            _fail()
        # Never ambient settings; an explicit proxy (ChatProviderConfig.proxy_url) reaches the provider only.
        options: dict[str, Any] = {"retries": 0, "trust_env": False}
        proxy = self.provider.effective_proxy()
        if proxy:
            options["proxy"] = proxy
        transport = _GuardedTransport(self, httpx.AsyncHTTPTransport(**options))
        client = httpx.AsyncClient(
            transport=transport, follow_redirects=False, trust_env=False,
            timeout=httpx.Timeout(30.0), limits=httpx.Limits(max_connections=1, max_keepalive_connections=1),
        )
        self._client = client
        sdk = AsyncOpenAI(api_key=key, base_url=base_url, max_retries=0, http_client=client, timeout=30.0)
        self._model = _BoundedChatModel(
            self._model_name, provider=OpenAIProvider(openai_client=sdk), attempt=self,
            profile=OpenAIModelProfile(
                openai_chat_supports_max_completion_tokens=self.provider.name == "openai",
            ),
        )
        return self._model

    def owns_model(self, model: Any) -> bool:
        return self._model is not None and model is self._model

    def _dispatch(self, request: httpx.Request, raw: bytes) -> _Receipt:
        # A paused purpose: refused before the request is counted, so the zero-dispatch proof still settles at 0.
        check_paused(scoped_purpose() or self.purpose)
        if self._closed or self._dispatched_requests >= self.config.max_requests:
            _fail()
        if request.method != "POST" or request.url != httpx.URL(self._endpoint):
            _fail()
        if request.headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
            _fail()
        if request.headers.get("content-encoding", "identity").lower() != "identity":
            _fail()
        # An ambient organization/project header can change the billed scope.
        if any(key in request.headers for key in ("openai-organization", "openai-project", "x-anthropic-beta")):
            _fail()
        if request.headers.get("x-stainless-retry-count", "0") != "0":
            _fail()
        if len(raw) > self.config.max_request_bytes:
            _fail()
        try:
            body = json.loads(raw, parse_float=Decimal, parse_constant=_invalid_constant, object_pairs_hook=_unique_object)
        except (ValueError, UnicodeError):
            _fail()
        if type(body) is not dict or set(body) - _ALLOWED_BODY:
            _fail()
        if body.get("model") != self._model_name or body.get("stream") is not True:
            _fail()
        if type(body.get("n", 1)) is not int or body.get("n", 1) != 1:
            _fail()
        cap_key = "max_tokens" if self.provider.name == "openrouter" else "max_completion_tokens"
        other_key = "max_completion_tokens" if cap_key == "max_tokens" else "max_tokens"
        output = body.get(cap_key)
        if other_key in body or type(output) is not int or not 1 <= output <= self.config.max_output_tokens:
            _fail()
        if body.get("stream_options") != {"include_usage": True}:
            _fail()
        self._validate_provider(body)
        self._validate_messages(body.get("messages"))
        self._validate_tools(body)
        # Local monetary slot: a thread-safe fence also covers accidental
        # cross-loop use. No network or await while this short lock is held.
        with self._fence:
            if self._closed or self._dispatched_requests >= self.config.max_requests:
                _fail()
            self._dispatched_requests += 1
            receipt = _Receipt()
            self._receipts.append(receipt)
        return receipt

    def _validate_provider(self, body: dict[str, Any]) -> None:
        if self.provider.name == "openai":
            if "provider" in body or body.get("service_tier") != "default":
                _fail()
            return
        if "service_tier" in body:
            _fail()
        options = body.get("provider")
        if type(options) is not dict or set(options) - (set(_PRIVACY_OPTIONS) | {"max_price", "only"}):
            _fail()
        expected = self._provider_options()
        if options.get("allow_fallbacks") is not False or options.get("require_parameters") is not True:
            _fail()
        if options.get("only") != expected["only"]:
            _fail()
        for key in ("zdr", "data_collection"):
            if key in options and options[key] != _PRIVACY_OPTIONS[key]:
                _fail()
        prices = options.get("max_price")
        if type(prices) is not dict or set(prices) != {"prompt", "completion", "request"}:
            _fail()
        for key, maximum in expected["max_price"].items():
            actual = prices[key]
            if type(actual) not in (int, Decimal) or Decimal(actual) != Decimal(str(maximum)):
                _fail()

    def _validate_messages(self, messages: Any) -> None:
        if type(messages) is not list or not messages:
            _fail()
        allowed = {"role", "content", "name", "tool_call_id", "tool_calls", "refusal"}
        for message in messages:
            if type(message) is not dict or set(message) - allowed:
                _fail()
            role = message.get("role")
            if role not in {"system", "developer", "user", "assistant", "tool"}:
                _fail()
            content = message.get("content")
            if type(content) is not str and not (content is None and role == "assistant" and message.get("tool_calls")):
                _fail()
            for key in ("name", "tool_call_id", "refusal"):
                if key in message and message[key] is not None and type(message[key]) is not str:
                    _fail()
            calls = message.get("tool_calls", [])
            if type(calls) is not list:
                _fail()
            for call in calls:
                if type(call) is not dict or set(call) != {"id", "type", "function"} or call["type"] != "function":
                    _fail()
                function = call["function"]
                if type(function) is not dict or set(function) != {"name", "arguments"}:
                    _fail()
                if type(call["id"]) is not str or type(function["name"]) is not str or type(function["arguments"]) is not str:
                    _fail()

    def _validate_tools(self, body: dict[str, Any]) -> None:
        tools = body.get("tools", [])
        if type(tools) is not list:
            _fail()
        for tool in tools:
            if type(tool) is not dict or set(tool) != {"type", "function"} or tool["type"] != "function":
                _fail()
            function = tool["function"]
            if type(function) is not dict or set(function) - {"name", "description", "parameters", "strict"}:
                _fail()
            if function.get("name") not in self._tool_names:
                _fail()
            if type(function.get("parameters")) is not dict:
                _fail()
        choice = body.get("tool_choice", "auto")
        if choice not in ("auto", "none", "required"):
            _fail()

    async def aclose(self) -> None:
        # Permanently fence BEFORE the first await. A waiting mapper/request
        # cannot dispatch after lifecycle proves zero attempts and releases.
        with self._fence:
            self._closed = True
            client = self._client
        if client is not None:
            await client.aclose()


__all__ = ["BoundedAttempt", "PaidBoundaryError", "validate_paid_kind"]
