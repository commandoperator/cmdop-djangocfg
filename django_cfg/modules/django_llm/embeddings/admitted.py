"""Canonical explicit OpenRouter document embedding route.

The SDK is lazy/optional. This internal operation is called by an admitted
workload, never a model tool. One guarded physical HTTP request, no ambient
key, retry, redirect, cache, debug payload or fallback. The caller owns the
durable admission; this module owns the exact wire and response contract.
"""

from __future__ import annotations

import hashlib
import json
import math
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from decimal import Decimal, ROUND_CEILING
from typing import Final

import httpx

from ..catalog.tasks import EMBED_FAST_MODELS, EMBEDDING_DIMENSIONS
from ..governance import check_paused as _check_paused

MODEL: Final = EMBED_FAST_MODELS[0]
# The one that keeps nothing for this model. OpenAI itself does not offer zero retention there, so with ``zdr`` below it can only refuse
# (OpenRouter's public list of zero-retention endpoints, 2026-12-28).
ENDPOINT: Final = "azure"
BASE_URL: Final = "https://openrouter.ai/api/v1"
PREPROCESSING: Final = "markdown-kb-v1"
MAX_ITEMS: Final = 8
MAX_INPUT_BYTES: Final = 8192
MAX_REQUEST_BYTES: Final = 256 * 1024
MAX_RESPONSE_BYTES: Final = 2 * 1024 * 1024
CONTEXT_TOKENS: Final = 8192
PRICE_PER_MILLION: Final = Decimal("0.02")
REQUEST_PRICE: Final = Decimal("0")
SDK_VERSION: Final = "1.3.244"


class EmbeddingUnavailable(RuntimeError):
    """Safe, content-free failure from a qualified embedding operation."""


def route_preferences() -> dict:
    return {
        "only": [ENDPOINT], "allow_fallbacks": False,
        "data_collection": "deny", "zdr": True,
        "require_parameters": True,
        "max_price": {"prompt": str(PRICE_PER_MILLION), "request": str(REQUEST_PRICE)},
    }


def route_fingerprint() -> str:
    raw = json.dumps({
        "provider": "openrouter", "url": BASE_URL, "model": MODEL,
        "dimensions": EMBEDDING_DIMENSIONS, "preprocessing": PREPROCESSING,
        "context_tokens": CONTEXT_TOKENS, "provider_preferences": route_preferences(),
        "sdk": SDK_VERSION, "max_items": MAX_ITEMS, "max_input_bytes": MAX_INPUT_BYTES,
    }, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(raw.encode()).hexdigest()


def reservation_micro_usd(count: int) -> int:
    if type(count) is not int or not 1 <= count <= MAX_ITEMS:
        raise EmbeddingUnavailable("invalid_batch")
    # Context ceiling per input, not an estimated token count. Fixed fee
    # ceiling is reviewed together with the exact route before approval.
    amount = Decimal(count * CONTEXT_TOKENS) * PRICE_PER_MILLION + REQUEST_PRICE * 1_000_000
    return max(1, int(amount.to_integral_value(rounding=ROUND_CEILING)))


def checked_vector(value: Sequence[float]) -> tuple[float, ...]:
    if not isinstance(value, (list, tuple)) or len(value) != EMBEDDING_DIMENSIONS:
        raise EmbeddingUnavailable("invalid_vector")
    if any(type(x) not in (float, int) for x in value):
        raise EmbeddingUnavailable("invalid_vector")
    try:
        result = tuple(float(x) for x in value)
    except (OverflowError, ValueError):
        raise EmbeddingUnavailable("invalid_vector") from None
    if any(not math.isfinite(x) or abs(x) > 1e6 for x in result) or not any(abs(x) >= 1e-30 for x in result):
        raise EmbeddingUnavailable("invalid_vector")
    return result


@dataclass(frozen=True)
class BatchResult:
    vectors: tuple[tuple[float, ...], ...]
    observed_micro_usd: int | None


def _expected_body(texts: tuple[str, ...]) -> dict:
    return {
        "input": list(texts), "model": MODEL, "dimensions": EMBEDDING_DIMENSIONS,
        "encoding_format": "float", "provider": route_preferences(),
    }


def _result(raw: bytes, count: int) -> BatchResult:
    try:
        data = json.loads(raw, parse_float=Decimal)
        if type(data) is not dict or data.get("model") != MODEL or data.get("object") != "list":
            raise EmbeddingUnavailable("unexpected_model")
        items = data.get("data")
        if type(items) is not list or len(items) != count:
            raise EmbeddingUnavailable("invalid_batch_response")
        indexed = {}
        for item in items:
            if type(item) is not dict or item.get("object") != "embedding" or item.get("document_index") is not None:
                raise EmbeddingUnavailable("invalid_batch_response")
            i = item.get("index")
            if type(i) is not int or not 0 <= i < count or i in indexed:
                raise EmbeddingUnavailable("invalid_batch_response")
            values = item.get("embedding")
            if type(values) is not list or any(type(v) not in (int, Decimal) for v in values):
                raise EmbeddingUnavailable("invalid_vector")
            indexed[i] = checked_vector([float(v) for v in values])
        usage = data.get("usage")
        observed = None
        if usage is not None:
            if type(usage) is not dict or usage.get("is_byok") is True:
                raise EmbeddingUnavailable("unexpected_billing")
            for field in ("prompt_tokens", "total_tokens"):
                if field in usage and (type(usage[field]) is not int or not 0 <= usage[field] <= count * CONTEXT_TOKENS):
                    raise EmbeddingUnavailable("unexpected_billing")
            cost = usage.get("cost")
            if cost is not None:
                if type(cost) not in (int, Decimal) or not Decimal(cost).is_finite() or cost < 0:
                    raise EmbeddingUnavailable("unexpected_billing")
                if Decimal(cost) * 1_000_000 > reservation_micro_usd(count):
                    raise EmbeddingUnavailable("billing_ceiling_exceeded")
                observed = int((Decimal(cost) * 1_000_000).to_integral_value(rounding=ROUND_CEILING))
        return BatchResult(tuple(indexed[i] for i in range(count)), observed)
    except EmbeddingUnavailable:
        raise
    except (TypeError, ValueError, ArithmeticError, KeyError):
        raise EmbeddingUnavailable("invalid_batch_response") from None


def _transport():
    from django_cfg.core import egress

    return httpx.HTTPTransport(retries=0, trust_env=False, **egress.transport_kwargs(BASE_URL))


class _Guard(httpx.BaseTransport):
    def __init__(self, key: str, texts: tuple[str, ...], admit: Callable[[int], None]):
        self.key = key
        self.texts = texts
        self.admit = admit
        self.inner = _transport()
        self.sent = False
        self.result: BatchResult | None = None

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        # Never trust generated SDK defaults or ambient routing. No physical
        # request is admitted until the actual serialized wire is checked.
        if self.sent:
            raise EmbeddingUnavailable("repeat_dispatch")
        if (request.method != "POST" or str(request.url) != BASE_URL + "/embeddings"
            or request.headers.get("authorization") != f"Bearer {self.key}"
            or request.headers.get("cookie") is not None
            or request.headers.get("accept-encoding") != "identity"):
            raise EmbeddingUnavailable("unexpected_request")
        body = request.read()
        if len(body) > MAX_REQUEST_BYTES:
            raise EmbeddingUnavailable("request_too_large")
        try:
            actual = json.loads(body)
        except (TypeError, ValueError):
            raise EmbeddingUnavailable("unexpected_request") from None
        if actual != _expected_body(self.texts):
            raise EmbeddingUnavailable("unexpected_request")
        self.sent = True
        self.admit(reservation_micro_usd(len(self.texts)))
        response = self.inner.handle_request(request)
        try:
            if response.status_code != 200:
                raise EmbeddingUnavailable("provider_rejected")
            if response.headers.get("content-encoding", "identity").lower() != "identity":
                raise EmbeddingUnavailable("unexpected_response_encoding")
            if response.headers.get("content-type", "").split(";", 1)[0].strip() != "application/json":
                raise EmbeddingUnavailable("unexpected_response_type")
            buf = bytearray()
            for chunk in response.stream:
                if len(buf) + len(chunk) > MAX_RESPONSE_BYTES:
                    raise EmbeddingUnavailable("response_too_large")
                buf.extend(chunk)
            raw = bytes(buf)
            self.result = _result(raw, len(self.texts))
            return httpx.Response(200, headers={"content-type": "application/json"}, content=raw, request=request)
        finally:
            response.close()

    def close(self) -> None:
        self.inner.close()


def _embed_batch(
    *, api_key: str, texts: Sequence[str], admit: Callable[[int], None],
) -> BatchResult:
    """Internal one-request SDK path; a durable caller must admit the send.

    No fallback to the legacy OpenRouterEmbedder or global LLM client.
    A paused purpose (``"knowledge"`` unless a scope set one) raises
    ``LLMPurposePaused`` first: no reservation, no request.
    """
    _check_paused(default="knowledge")  # `admit` here is the caller's ledger callable
    inputs = tuple(texts)
    reservation_micro_usd(len(inputs))
    if any(type(t) is not str or not t.strip() or len(t.encode("utf-8")) > MAX_INPUT_BYTES for t in inputs):
        raise EmbeddingUnavailable("invalid_input")
    if not api_key or api_key != api_key.strip() or any(ord(c) < 32 or ord(c) > 126 for c in api_key):
        raise EmbeddingUnavailable("missing_connection")
    try:
        from importlib.metadata import version

        if version("openrouter") != SDK_VERSION:
            raise EmbeddingUnavailable("unqualified_sdk")
        from openrouter import OpenRouter
        from openrouter.utils.logger import NoOpLogger

        guard = _Guard(api_key, inputs, admit)
        with httpx.Client(
            transport=guard, trust_env=False, follow_redirects=False,
            headers={"accept-encoding": "identity"}, timeout=20.0,
        ) as client:
            sdk = OpenRouter(
                api_key=api_key, server_url=BASE_URL, client=client,
                retry_config=None, timeout_ms=20_000, debug_logger=NoOpLogger(),
            )
            sdk.embeddings.generate(
                input=list(inputs), model=MODEL, dimensions=EMBEDDING_DIMENSIONS,
                encoding_format="float", provider=route_preferences(), retries=None,
            )
            if not guard.sent or guard.result is None:
                raise EmbeddingUnavailable("invalid_batch_response")
            return guard.result
    except EmbeddingUnavailable:
        raise
    except Exception:
        # SDK errors may include keys, request bodies or provider responses.
        raise EmbeddingUnavailable("embedding_unavailable") from None
