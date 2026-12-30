"""
OpenRouter Models Cache - Fetch and cache available models with pricing
Originally adapted from unreal_llm; now part of django_cfg.modules.django_llm.
"""

import asyncio
import json
import os
import logging
import threading
import time
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional

import aiohttp
from cachetools import TTLCache

logger = logging.getLogger(__name__)

@dataclass
class ModelPricing:
    """Model pricing — the single source of truth for token cost.

    UNITS (pinned): ``prompt_price`` and ``completion_price`` are USD per
    **1M tokens** (e.g. gpt-4o-mini prompt=0.15 == $0.15/1M). OpenRouter's
    ``/models`` API returns USD **per token** as a string (e.g.
    "0.00000015"); ``_price_per_million`` multiplies by 1e6 at the
    population site so EVERYTHING downstream is per-1M. Cost math lives in
    :meth:`cost` — call it, never re-derive the ``/ 1e6`` division.
    """
    prompt_price: float  # USD per 1M input tokens
    completion_price: float  # USD per 1M output tokens
    currency: str = "USD"
    # OpenRouter's `image` field — documented as a per-IMAGE fee (schema:
    # "pricing per 1 image"), stored RAW (unscaled), unlike prompt/completion
    # which are ×1e6 → per-1M. Deliberately NOT used in `cost()`: the only
    # models that set it are Gemini, where it equals the per-token prompt rate
    # because Gemini image input is already counted in `prompt_tokens` — so
    # `cost(prompt_tokens, ...)` already bills it. Adding it would double-count.
    # See @docs/pricing-units-audit.md "Universality audit".
    image_price: float = 0.0

    def cost(self, tokens_input: int, tokens_output: int) -> float:
        """USD cost for the given token counts (per-1M pricing → USD).

        The ONE place token-cost arithmetic lives. Both the registry and
        the vision client route through this so the ``/ 1_000_000`` unit
        conversion can never drift (the bug that booked an 8.5k-token OCR
        as ~$1294 instead of ~$0.0013).
        """
        return (
            (tokens_input / 1_000_000) * self.prompt_price
            + (tokens_output / 1_000_000) * self.completion_price
        )

@dataclass
class OpenRouterModel:
    """OpenRouter model information from the /models catalogue"""
    id: str
    name: str
    description: Optional[str]
    context_length: int
    pricing: ModelPricing
    provider: str
    tags: List[str]
    is_available: bool = True
    input_modalities: List[str] = field(default_factory=list)
    output_modalities: List[str] = field(default_factory=list)
    max_completion_tokens: Optional[int] = None
    is_moderated: bool = False
    # OpenRouter `supported_parameters` — e.g. "response_format",
    # "structured_outputs", "tools", "reasoning". Drives the advisory layer.
    supported_parameters: List[str] = field(default_factory=list)
    # True when this entry came from OpenRouter's `/embeddings/models`
    # endpoint (or its output modality is "embedding"). Embedding models
    # have a prompt price but no completion price; the pricing-sync uses
    # this flag to write `capabilities.embeddings=True` rows into the DB.
    is_embedding: bool = False

    # ── Derived capability getters (centralized here so every consumer —
    #    the gateway catalog ingest, a future SDK, django — reads the SAME
    #    capability logic instead of re-deriving it from raw fields). ──

    @property
    def vendor(self) -> str:
        """Real vendor from the slug prefix (OpenRouter rarely sends `provider`).
        `anthropic/claude-haiku-4.5` → `anthropic`."""
        return self.id.split("/", 1)[0] if "/" in self.id else (self.provider or "")

    @property
    def supports_tools(self) -> bool:
        return "tools" in self.supported_parameters

    @property
    def supports_vision(self) -> bool:
        return "image" in self.input_modalities

    @property
    def supports_structured(self) -> bool:
        return any(
            p in self.supported_parameters
            for p in ("structured_outputs", "response_format")
        )

    @property
    def supports_reasoning(self) -> bool:
        return "reasoning" in self.supported_parameters

    @property
    def is_text_chat(self) -> bool:
        """Usable for a prose/tool chat turn: text in, text out (or unspecified).
        Excludes image-only / audio-only / embedding-only entries."""
        return "text" in self.input_modalities and (
            "text" in self.output_modalities or not self.output_modalities
        )

    @property
    def max_price_per_1m(self) -> float:
        """The higher of prompt/completion $/1M — the figure a price cap checks."""
        return max(self.pricing.prompt_price or 0.0, self.pricing.completion_price or 0.0)


@dataclass
class EndpointStats:
    """Per-model speed/health from OpenRouter's `/models/{slug}/endpoints`,
    computed by OpenRouter over real fleet traffic (rolling 30m). The best
    endpoint's figures — latency in ms, throughput in tok/s, uptime as a fraction.
    Any field may be None when OpenRouter hasn't measured it."""

    model_id: str
    latency_p50_ms: Optional[float] = None
    latency_p90_ms: Optional[float] = None
    throughput_tok_s: Optional[float] = None
    uptime_1d: Optional[float] = None


def _price_per_million(raw: Any) -> float:
    """Convert an OpenRouter per-token price (a string like "0.00000015")
    to a per-1M-token float — the unit ModelPricing and the cost math use."""
    try:
        return float(raw or 0.0) * 1_000_000
    except (TypeError, ValueError):
        return 0.0

class ModelsCache:
    """Cache for OpenRouter models with pricing information"""

    DEFAULT_TTL = 86400  # 24 hours default
    DEFAULT_CACHE_SIZE = 100
    # v3: includes the 26 embedding models merged from OpenRouter's
    # /api/v1/embeddings/models endpoint (is_embedding flag). The version bump
    # invalidates a pre-fix v2 cache automatically, so a deployed node picks up
    # embeddings on its next fetch instead of serving a stale chat-only cache for
    # up to the 24h TTL.
    CACHE_FILENAME = "openrouter_models_v3.json"

    # A request path never waits longer than this for a cold catalogue; the fetch goes on in the background.
    SYNC_WAIT_S = 3.0
    # One catalogue fetch, start to last byte. A per-read socket timeout alone lets a trickling body run for minutes
    # (seen on a server of ours, 2026-12-08: the 1 MB list stalled after 500 KB).
    FETCH_DEADLINE_S = 30.0
    # After a failed or stale fetch, wait this long before the next attempt in this process.
    RETRY_INTERVAL_S = 600.0
    # How often a process looks at the stored catalogue again (the scheduled refresh writes it).
    STORE_CHECK_INTERVAL_S = 300.0
    _slot = None  # store.Slot, created on first use (process-wide)

    # Process-wide, per cache file: every ``ModelsCache()`` shares one catalogue and one fetch in flight. Callers
    # create instances freely (one per priced run); without this each new instance started its own blocking fetch.
    _shared_lock = threading.Lock()
    _shared: Dict[str, Dict[str, Any]] = {}

    def __init__(self,
                 api_key: Optional[str] = None,
                 cache_dir: Optional[Path] = None,
                 cache_ttl: int = DEFAULT_TTL,
                 max_cache_size: int = DEFAULT_CACHE_SIZE):
        """
        Initialize models cache

        Args:
            api_key: OpenRouter API key — defaults to the central
                     `_integration.get_api_keys()` accessor when omitted.
            cache_dir: Directory for persistent cache files
            cache_ttl: Cache TTL in seconds (default: 24 hours)
            max_cache_size: Maximum cache size
        """
        if not api_key:
            from .._integration import get_api_keys
            api_key = get_api_keys()["openrouter"]
        self.api_key = api_key
        self.cache_ttl = cache_ttl
        self.max_cache_size = max_cache_size

        # Determine cache directory using builder
        from ..storage.dirs import get_models_cache_dir
        self.cache_dir = get_models_cache_dir(cache_dir)
        self.cache_file = self.cache_dir / self.CACHE_FILENAME

        # Memory cache
        self.cache = TTLCache(maxsize=max_cache_size, ttl=cache_ttl)
        self.last_fetch_time: Optional[datetime] = None
        self.models: Dict[str, OpenRouterModel] = {}

        # Cache key for models list
        self.models_cache_key = "openrouter_models"

        # The process already holds this catalogue (another instance loaded or fetched it): use it, no file read.
        shared = self._shared_state()
        if shared.get("models"):
            self.models = shared["models"]
            self.last_fetch_time = shared.get("fetch_time")
        elif not self._sync_from_store():
            # No stored catalogue: an older release's cache file is the seed (a stale file too: see
            # ``_load_from_file``), imported once into the database so every process gets it.
            if self._load_from_file():
                self._import_file_into_store()

    # --- the stored catalogue (django_cfg_refreshed_data) ------------------------------------------------------

    @staticmethod
    def _store_slot():
        if ModelsCache._slot is None:
            from django_cfg.apps.system.refreshed.store import KEY_LLM_MODELS, Slot

            ModelsCache._slot = Slot(KEY_LLM_MODELS, ModelsCache.STORE_CHECK_INTERVAL_S)
        return ModelsCache._slot

    def _sync_from_store(self) -> bool:
        """Adopt the stored catalogue when it is newer than the one held. True when the catalogue changed.

        The scheduled ``llm_models_refresh`` writes the row; every process follows it within
        ``STORE_CHECK_INTERVAL_S`` (the check runs in the background once a catalogue is held).
        """
        try:
            snap = self._store_slot().get()
        except Exception:  # noqa: BLE001 - pricing never fails on the store
            return False
        if snap is None:
            return False
        fetched = snap.fetched_at.astimezone().replace(tzinfo=None)
        if self.models and self.last_fetch_time is not None and fetched <= self.last_fetch_time:
            return False
        if not self._apply_payload(snap.payload):
            return False
        self.last_fetch_time = fetched
        self.cache[self.models_cache_key] = {"models": self.models, "fetch_time": self.last_fetch_time}
        self._publish()
        return True

    def _store(self, source: str = "fetched") -> bool:
        from django_cfg.apps.system.refreshed import store

        if not store.write(store.KEY_LLM_MODELS, self._payload(), fetched_at=self.last_fetch_time, source=source):
            return False
        try:
            self._store_slot().check()
        except Exception:  # noqa: BLE001
            pass
        return True

    def _import_file_into_store(self) -> None:
        from django_cfg.apps.system.refreshed import store

        if self.models and store.read(store.KEY_LLM_MODELS) is None and self._store(source="imported"):
            logger.info("Imported the OpenRouter catalogue from %s into the database", self.cache_file)

    def _load_from_file(self) -> bool:
        """Load models from file cache"""
        try:
            if not self.cache_file.exists():
                return False

            with open(self.cache_file, encoding='utf-8') as f:
                data = json.load(f)

            # Check if cache is still valid
            fetch_time_str = data.get('fetch_time')
            if fetch_time_str:
                fetch_time = datetime.fromisoformat(fetch_time_str)
                age = datetime.now() - fetch_time
                if age > timedelta(seconds=self.cache_ttl):
                    # Expired is not useless: prices change slowly, and an empty catalogue prices nothing. Use it,
                    # and let ``_ensure_models`` refresh it in the background.
                    logger.info("Using a stale OpenRouter catalogue from %s (%.1f h old) until a refresh succeeds",
                                self.cache_file, age.total_seconds() / 3600)

            if not self._apply_payload(data):
                return False

            if fetch_time_str:
                self.last_fetch_time = datetime.fromisoformat(fetch_time_str)

            # Also update memory cache
            self.cache[self.models_cache_key] = {
                "models": self.models,
                "fetch_time": self.last_fetch_time
            }

            logger.info(f"Loaded {len(self.models)} models from file cache")
            self._publish()
            return True

        except Exception as e:
            logger.warning(f"Failed to load models from file cache: {e}")
            return False

    def _apply_payload(self, data: Dict[str, Any]) -> bool:
        """Parse a stored catalogue (``_payload`` shape) into ``self.models``. False when it holds no model."""
        parsed: Dict[str, OpenRouterModel] = {}
        for model_id, model_data in ((data or {}).get('models') or {}).items():
            try:
                pricing = ModelPricing(
                    prompt_price=float(model_data['pricing'].get('prompt_price') or 0.0),
                    completion_price=float(model_data['pricing'].get('completion_price') or 0.0),
                    currency=model_data['pricing']['currency'],
                    image_price=model_data['pricing'].get('image_price', 0.0)
                )
                parsed[model_id] = OpenRouterModel(
                    id=model_data['id'],
                    name=model_data['name'],
                    description=model_data.get('description'),
                    context_length=model_data['context_length'],
                    pricing=pricing,
                    provider=model_data['provider'],
                    tags=model_data.get('tags', []),
                    is_available=model_data.get('is_available', True),
                    input_modalities=model_data.get('input_modalities', []),
                    output_modalities=model_data.get('output_modalities', []),
                    max_completion_tokens=model_data.get('max_completion_tokens'),
                    is_moderated=model_data.get('is_moderated', False),
                    supported_parameters=model_data.get('supported_parameters', []),
                    is_embedding=model_data.get('is_embedding', False)
                )
            except Exception as e:
                logger.warning(f"Failed to parse cached model {model_id}: {e}")
        if not parsed:
            return False
        self.models = parsed
        return True

    def _payload(self) -> Dict[str, Any]:
        """The catalogue as stored (the database row and the cache file share this shape)."""
        models_data = {}
        for model_id, model_info in self.models.items():
            models_data[model_id] = {
                'id': model_info.id,
                'name': model_info.name,
                'description': model_info.description,
                'context_length': model_info.context_length,
                'pricing': {
                    'prompt_price': model_info.pricing.prompt_price,
                    'completion_price': model_info.pricing.completion_price,
                    'currency': model_info.pricing.currency,
                    'image_price': model_info.pricing.image_price
                },
                'provider': model_info.provider,
                'tags': model_info.tags,
                'is_available': model_info.is_available,
                'input_modalities': model_info.input_modalities,
                'output_modalities': model_info.output_modalities,
                'max_completion_tokens': model_info.max_completion_tokens,
                'is_moderated': model_info.is_moderated,
                'supported_parameters': model_info.supported_parameters,
                'is_embedding': model_info.is_embedding
            }
        return {
            'models': models_data,
            'fetch_time': self.last_fetch_time.isoformat() if self.last_fetch_time else None,
            'cache_ttl': self.cache_ttl,
            'total_models': len(self.models)
        }

    def _save_to_file(self) -> bool:
        """Save models to the cache file: only when the database cannot take them (no table yet, no DB)."""
        try:
            # One temp name per process: every worker of a fresh container saves at the same moment, and a shared
            # `.tmp` made the loser's rename fail with ENOENT (mls, 2.3.406 start-up, four errors).
            temp_file = self.cache_file.with_suffix(f'.{os.getpid()}.tmp')
            with open(temp_file, 'w', encoding='utf-8') as f:
                json.dump(self._payload(), f, indent=2, ensure_ascii=False)
            temp_file.replace(self.cache_file)
            logger.debug(f"Saved {len(self.models)} models to file cache")
            return True
        except Exception as e:
            logger.error(f"Failed to save models to file cache: {e}")
            return False

    async def fetch_models(self, force_refresh: bool = False) -> Dict[str, OpenRouterModel]:
        """
        Fetch models from OpenRouter API

        Args:
            force_refresh: Force refresh even if cache is valid

        Returns:
            Dictionary of model_id -> OpenRouterModel
        """
        # Check memory cache first
        if not force_refresh and self.models_cache_key in self.cache:
            logger.debug("Using cached models from memory")
            cached_data = self.cache[self.models_cache_key]
            self.models = cached_data["models"]
            self.last_fetch_time = cached_data["fetch_time"]
            return self.models

        # Check if we have models from file cache and they're still valid
        if not force_refresh and self.models and self.last_fetch_time:
            if datetime.now() - self.last_fetch_time < timedelta(seconds=self.cache_ttl):
                logger.debug("Using models from file cache")
                # Update memory cache
                self.cache[self.models_cache_key] = {
                    "models": self.models,
                    "fetch_time": self.last_fetch_time
                }
                return self.models

        logger.info("Fetching models from OpenRouter API")

        try:
            from django_cfg.core import egress

            async with aiohttp.ClientSession() as session:
                async with session.get(
                    "https://openrouter.ai/api/v1/models",
                    **egress.aiohttp_kwargs("https://openrouter.ai/"),
                    headers={
                        "Authorization": f"Bearer {self.api_key}",
                        "Content-Type": "application/json"
                    },
                    timeout=aiohttp.ClientTimeout(total=30)
                ) as response:
                    response.raise_for_status()
                    data = await response.json()

                    # Parse models
                    self.models = {}
                    for model_data in data.get("data", []):
                        model_info = self._parse_model_data(model_data)
                        if model_info:
                            self.models[model_info.id] = model_info

                    # Merge the dedicated embeddings catalogue. OpenRouter
                    # exposes embedding models on a SEPARATE endpoint that the
                    # chat `/models` list omits; without this the DB has no
                    # embedding prices and the gateway bills `DEFAULT_PRICING`.
                    await self._fetch_embedding_models(session)

                    # Update cache
                    self.last_fetch_time = datetime.now()
                    self.cache[self.models_cache_key] = {
                        "models": self.models,
                        "fetch_time": self.last_fetch_time
                    }

                    # The database when this thread may use it, else the cache file
                    self._store() or self._save_to_file()
                    self._publish()

                    logger.info(f"Fetched {len(self.models)} models from OpenRouter")
                    return self.models

        except aiohttp.ClientError as e:
            logger.error(f"Failed to fetch models: {e}")
            # Return cached models if available
            if self.models:
                logger.info(f"Using stale cached models ({len(self.models)} models)")
                return self.models
            raise
        except Exception as e:
            logger.error(f"Unexpected error fetching models: {e}")
            # Return cached models if available
            if self.models:
                logger.info(f"Using stale cached models ({len(self.models)} models)")
                return self.models
            raise

    async def _fetch_embedding_models(
        self, session: "aiohttp.ClientSession"
    ) -> None:
        """Merge OpenRouter's embeddings catalogue into ``self.models``.

        OpenRouter lists embedding models on a SEPARATE endpoint
        (``/api/v1/embeddings/models``) that the chat ``/models`` response
        does NOT include. Each entry has the same object shape (per-token
        string ``pricing.prompt``), so it reuses ``_parse_model_data`` with
        ``is_embedding=True``. The merged entry keeps OpenRouter's id (e.g.
        ``openai/text-embedding-3-small``), which is exactly the model_id the
        gateway charges on.

        Best-effort: any failure logs and leaves the chat models intact — an
        embeddings outage must never break the whole sync.
        """
        try:
            async with session.get(
                "https://openrouter.ai/api/v1/embeddings/models",
                headers={
                    "Authorization": f"Bearer {self.api_key}",
                    "Content-Type": "application/json",
                },
                timeout=aiohttp.ClientTimeout(total=30),
            ) as response:
                response.raise_for_status()
                data = await response.json()
        except Exception as e:  # noqa: BLE001 — embeddings are additive
            logger.warning(f"Failed to fetch embedding models: {e}")
            return

        added = 0
        for model_data in data.get("data", []):
            model_info = self._parse_model_data(model_data, is_embedding=True)
            if model_info:
                self.models[model_info.id] = model_info
                added += 1
        logger.info(f"Merged {added} embedding models from OpenRouter")

    # --- process-wide catalogue -------------------------------------------------------------------------------

    def _shared_state(self) -> Dict[str, Any]:
        with self._shared_lock:
            return self._shared.setdefault(str(self.cache_file), {})

    def _publish(self) -> None:
        """Make this instance's catalogue the process's (after a load or a fetch)."""
        state = self._shared_state()
        with self._shared_lock:
            state["models"] = self.models
            state["fetch_time"] = self.last_fetch_time

    def _is_stale(self) -> bool:
        # No fetch time with models present: a catalogue handed in directly (tests, a host's own table), not stale.
        return self.last_fetch_time is not None and datetime.now() - self.last_fetch_time > timedelta(seconds=self.cache_ttl)

    def _ensure_models(self) -> None:
        """Make sure there is a catalogue to price with, without blocking a request on the network.

        - The stored catalogue (database row) is followed first: the scheduled ``llm_models_refresh`` (registered by
          django-cfg when django_rq is on) keeps it fresh, so with a working scheduler this process never fetches.
        - A fresh catalogue: nothing to do.
        - A stale one (no scheduler, or it keeps failing): used as is; one background refresh is started (at most
          every ``RETRY_INTERVAL_S``).
        - None at all (a cold node, empty database): a background fetch is started and this call waits for it at
          most ``SYNC_WAIT_S``. A run priced before it lands is unpriced (``None``), never priced at 0.
        """
        shared = self._shared_state()
        if not self.models and shared.get("models"):
            self.models = shared["models"]
            self.last_fetch_time = shared.get("fetch_time")
        # The scheduled refresh writes the database row: follow it, so a fresh row means no fetch here.
        self._sync_from_store()
        if self.models and not self._is_stale():
            return
        thread = self._start_background_refresh()
        if not self.models and thread is not None:
            thread.join(self.SYNC_WAIT_S)
            if shared.get("models"):
                self.models = shared["models"]
                self.last_fetch_time = shared.get("fetch_time")

    def _start_background_refresh(self) -> "Optional[threading.Thread]":
        """Start one catalogue fetch for this process unless one runs or the last try was recent; return its thread."""
        if not self.api_key:
            return None
        state = self._shared_state()
        with self._shared_lock:
            running = state.get("thread")
            if running is not None and running.is_alive():
                return running
            last = state.get("attempt_at")
            if last is not None and time.monotonic() - last < self.RETRY_INTERVAL_S:
                return None
            state["attempt_at"] = time.monotonic()
            from django_cfg.core.utils.background import own_connections

            thread = threading.Thread(target=own_connections(self._fetch_models_sync), name="openrouter-catalogue", daemon=True)
            state["thread"] = thread
        thread.start()
        return thread

    def refresh(self) -> bool:
        """Fetch the catalogue now, in this thread (the scheduled job). True when it was replaced."""
        before = self.last_fetch_time
        self._fetch_models_sync()
        return self.last_fetch_time is not None and self.last_fetch_time != before

    def _read_json(self, url: str) -> Any:
        """GET ``url`` through the egress, whole body within ``FETCH_DEADLINE_S``, parsed as JSON."""
        import urllib.request

        from django_cfg.core import egress

        deadline = time.monotonic() + self.FETCH_DEADLINE_S
        request = urllib.request.Request(url, headers={"Authorization": f"Bearer {self.api_key}"})
        chunks: List[bytes] = []
        with egress.urlopen(request, timeout=min(20.0, self.FETCH_DEADLINE_S)) as response:
            while True:
                if time.monotonic() > deadline:
                    raise TimeoutError(f"{url}: body not complete within {self.FETCH_DEADLINE_S:.0f} s")
                chunk = response.read(64 * 1024)
                if not chunk:
                    break
                chunks.append(chunk)
        return json.loads(b"".join(chunks).decode("utf-8"))

    def _fetch_models_sync(self) -> None:
        """Synchronous catalogue fetch (urllib, no event loop): the background refresh and the scheduled job.

        Best-effort: a failure keeps the catalogue already held (a stale one included) and logs one warning with its
        age. There is no static price table; a model missing from the catalogue is unpriced, never free.
        """
        if not self.api_key:
            return
        try:
            payload = self._read_json("https://openrouter.ai/api/v1/models")
            models: Dict[str, OpenRouterModel] = {}
            for model_data in payload.get("data", []):
                model_info = self._parse_model_data(model_data)
                if model_info:
                    models[model_info.id] = model_info
            # Merge embedding catalogue (separate endpoint). Best-effort.
            try:
                emb_payload = self._read_json("https://openrouter.ai/api/v1/embeddings/models")
                for model_data in emb_payload.get("data", []):
                    model_info = self._parse_model_data(model_data, is_embedding=True)
                    if model_info:
                        models[model_info.id] = model_info
            except Exception as e:  # noqa: BLE001 — embeddings are additive
                logger.warning("Sync embedding fetch failed: %s", e)
            if models:
                self.models = models
                self.last_fetch_time = datetime.now()
                self.cache[self.models_cache_key] = {
                    "models": self.models,
                    "fetch_time": self.last_fetch_time,
                }
                self._store() or self._save_to_file()
                self._publish()
                logger.info("Fetched %d models from OpenRouter (sync)", len(models))
        except Exception as e:
            from django_cfg.apps.system.refreshed import store

            store.record_error(store.KEY_LLM_MODELS, f"{type(e).__name__}: {e}")
            if self.models and self.last_fetch_time:
                age_h = (datetime.now() - self.last_fetch_time).total_seconds() / 3600
                logger.warning("OpenRouter catalogue fetch failed (%s); keeping the %d-model catalogue from %.1f h ago",
                               e, len(self.models), age_h)
            else:
                logger.warning("OpenRouter catalogue fetch failed (%s); no catalogue yet, runs are unpriced until one "
                               "lands", e)

    def _parse_model_data(
        self, model_data: Dict[str, Any], *, is_embedding: bool = False
    ) -> Optional[OpenRouterModel]:
        """Parse model data from an OpenRouter `/models` or
        `/embeddings/models` entry.

        Both endpoints share the same object shape (``id``, ``name``,
        ``pricing`` with per-token string prices, ``architecture``), so the
        embedding path reuses this parser. ``is_embedding`` marks rows that
        came from the embeddings endpoint; it is OR-ed with an
        ``"embedding"`` output modality so either signal flags the model.
        Embedding models have a prompt price but no completion price.
        """
        try:
            # Check required fields
            if not model_data.get("id") or not model_data.get("name"):
                return None

            # Extract pricing — OpenRouter sends per-token strings; store
            # per-1M-token floats so cost math never trips on a str.
            pricing_data = model_data.get("pricing", {})
            pricing = ModelPricing(
                prompt_price=_price_per_million(pricing_data.get("prompt")),
                completion_price=_price_per_million(pricing_data.get("completion")),
                currency=pricing_data.get("currency", "USD"),
                image_price=float(pricing_data.get("image", 0.0) or 0.0)
            )

            # Capabilities from architecture / top_provider blocks
            architecture = model_data.get("architecture", {})
            top_provider = model_data.get("top_provider", {})
            output_modalities = architecture.get("output_modalities", [])
            embedding = is_embedding or ("embedding" in output_modalities)

            # Create model info
            model_info = OpenRouterModel(
                id=model_data.get("id", ""),
                name=model_data.get("name", ""),
                description=model_data.get("description"),
                context_length=model_data.get("context_length", 0),
                pricing=pricing,
                provider=model_data.get("provider", ""),
                tags=model_data.get("tags", []),
                is_available=model_data.get("available", True),
                input_modalities=architecture.get("input_modalities", []),
                output_modalities=output_modalities,
                max_completion_tokens=top_provider.get("max_completion_tokens"),
                is_moderated=top_provider.get("is_moderated", False),
                supported_parameters=model_data.get("supported_parameters", []),
                is_embedding=embedding
            )

            return model_info

        except Exception as e:
            logger.warning(f"Failed to parse model data: {e}")
            return None

    async def fetch_endpoint_stats(self, slug: str) -> Optional[EndpointStats]:
        """Fetch per-model speed/health from OpenRouter's
        `/models/{slug}/endpoints` (latency/throughput/uptime percentiles, computed
        over real fleet traffic — far more representative than a self-probe, and
        free on the same key). Returns the BEST endpoint's figures (lowest p50
        latency), or None on any failure. Percentiles are only visible when
        authenticated, which we are.

        `slug` is the OpenRouter id WITHOUT any local prefix, e.g.
        "anthropic/claude-haiku-4.5" (strip a leading "openrouter/" first)."""
        slug = slug.removeprefix("openrouter/")
        url = f"https://openrouter.ai/api/v1/models/{slug}/endpoints"
        try:
            from django_cfg.core import egress

            async with aiohttp.ClientSession() as session:
                async with session.get(
                    url,
                    **egress.aiohttp_kwargs(url),
                    headers={"Authorization": f"Bearer {self.api_key}"},
                    timeout=aiohttp.ClientTimeout(total=15),
                ) as response:
                    response.raise_for_status()
                    data = await response.json()
        except Exception as e:  # noqa: BLE001 — best-effort signal
            logger.warning(f"Failed to fetch endpoint stats for {slug}: {e}")
            return None

        endpoints = (data.get("data") or {}).get("endpoints") or []
        if not endpoints:
            return None

        def _p50(ep: dict) -> float:
            lat = ep.get("latency_last_30m") or {}
            return float(lat.get("p50") or float("inf"))

        best = min(endpoints, key=_p50)
        lat = best.get("latency_last_30m") or {}
        tp = best.get("throughput_last_30m") or {}

        def _f(v: Any) -> Optional[float]:
            try:
                return float(v) if v is not None else None
            except (TypeError, ValueError):
                return None

        return EndpointStats(
            model_id=slug,
            latency_p50_ms=_f(lat.get("p50")),
            latency_p90_ms=_f(lat.get("p90")),
            throughput_tok_s=_f(tp.get("p50")),
            uptime_1d=_f(best.get("uptime_last_1d")),
        )

    def get_model(self, model_id: str, *, fetch: bool = True) -> Optional[OpenRouterModel]:
        """Get model information by ID — lazily populates the catalogue.

        ``fetch=False`` never touches the network: only what the on-disk cache already
        holds is searched (an offline-safe lookup for code that must not block).
        """
        if fetch:
            self._ensure_models()
        return self.models.get(model_id)

    def get_models_by_provider(self, provider: str) -> List[OpenRouterModel]:
        """Get all models from a specific provider"""
        return [model for model in self.models.values() if model.provider == provider]

    def get_models_by_price_range(self,
                                 min_price: float = 0.0,
                                 max_price: float = float('inf'),
                                 price_type: str = "prompt") -> List[OpenRouterModel]:
        """
        Get models within a price range
        
        Args:
            min_price: Minimum price per 1M tokens
            max_price: Maximum price per 1M tokens
            price_type: "prompt" or "completion"
            
        Returns:
            List of models in price range
        """
        filtered_models = []

        for model in self.models.values():
            if not model.is_available:
                continue

            price = model.pricing.prompt_price if price_type == "prompt" else model.pricing.completion_price

            if min_price <= price <= max_price:
                filtered_models.append(model)

        # Sort by price
        filtered_models.sort(key=lambda m: m.pricing.prompt_price if price_type == "prompt" else m.pricing.completion_price)

        return filtered_models

    def get_free_models(self) -> List[OpenRouterModel]:
        """Get all free models (price = 0)"""
        return self.get_models_by_price_range(0.0, 0.0)

    def get_budget_models(self, max_price: float = 1.0) -> List[OpenRouterModel]:
        """Get budget models (price <= max_price)"""
        return self.get_models_by_price_range(0.0, max_price)

    def get_premium_models(self, min_price: float = 10.0) -> List[OpenRouterModel]:
        """Get premium models (price >= min_price)"""
        return self.get_models_by_price_range(min_price, float('inf'))

    def eligible_models(
        self,
        *,
        max_price_per_1m: float = float('inf'),
        require_tools: bool = False,
        require_vision: bool = False,
        text_chat_only: bool = True,
        available_only: bool = True,
    ) -> List[OpenRouterModel]:
        """The CENTRAL model-selection surface: live catalogue filtered by the
        policies every consumer needs (price cap, capability requirements, chat
        usability). Sorted cheapest-first. The gateway catalog ingest, the coding
        picker, and a future SDK all call THIS instead of re-deriving filters.

        - max_price_per_1m: drop "ugly-expensive" models above this $/1M ceiling.
        - require_tools / require_vision: keep only capable models.
        - text_chat_only: exclude image/audio/embedding-only entries.
        """
        out = [
            m
            for m in self.models.values()
            if (not available_only or m.is_available)
            and (not text_chat_only or m.is_text_chat)
            and (not require_tools or m.supports_tools)
            and (not require_vision or m.supports_vision)
            and m.max_price_per_1m <= max_price_per_1m
        ]
        out.sort(key=lambda m: m.pricing.prompt_price or 0.0)
        return out

    def embedding_models(self, *, available_only: bool = True) -> List[OpenRouterModel]:
        """All embedding models in the catalogue (from OpenRouter's
        ``/embeddings/models`` endpoint). These are excluded from
        ``eligible_models`` (which is text-chat-only) so the pricing-sync
        pulls them through THIS accessor to write embedding rows to the DB.
        Sorted cheapest-first by prompt price."""
        out = [
            m
            for m in self.models.values()
            if m.is_embedding and (not available_only or m.is_available)
        ]
        out.sort(key=lambda m: m.pricing.prompt_price or 0.0)
        return out

    def coding_models(
        self, *, max_price_per_1m: float = float('inf')
    ) -> List[OpenRouterModel]:
        """Tool-capable text-chat models under a price cap, cheapest-first — the
        ready coding/agent picker surface. Quality ranking (e.g. an Artificial
        Analysis coding index) is layered by the caller when available."""
        return self.eligible_models(
            max_price_per_1m=max_price_per_1m, require_tools=True
        )

    def search_models(self, query: str) -> List[OpenRouterModel]:
        """Search models by name, description, or tags"""
        query_lower = query.lower()
        results = []

        for model in self.models.values():
            # Search in name
            if query_lower in model.name.lower():
                results.append(model)
                continue

            # Search in description
            if model.description and query_lower in model.description.lower():
                results.append(model)
                continue

            # Search in tags
            if any(query_lower in tag.lower() for tag in model.tags):
                results.append(model)
                continue

        return results

    def get_model_cost_estimate(self,
                               model_id: str,
                               input_tokens: int,
                               output_tokens: int) -> Optional[float]:
        """
        Estimate cost for a model
        
        Args:
            model_id: Model ID
            input_tokens: Number of input tokens
            output_tokens: Number of output tokens
            
        Returns:
            Estimated cost in USD
        """
        model = self.get_model(model_id)
        if not model:
            return None

        return model.pricing.cost(input_tokens, output_tokens)

    def calculate_cost_from_usage(
        self, model_id: str, usage: Dict[str, int], *, fetch: bool = True
    ) -> Optional[float]:
        """
        Calculate cost from OpenAI usage object
        
        Args:
            model_id: Model ID
            usage: Usage dict with prompt_tokens, completion_tokens, total_tokens
            fetch: ``False`` = use the on-disk cache only, never the network
            
        Returns:
            Calculated cost in USD
        """
        model = self.get_model(model_id, fetch=fetch)
        if not model:
            return None

        prompt_tokens = usage.get('prompt_tokens', 0)
        completion_tokens = usage.get('completion_tokens', 0)

        return model.pricing.cost(prompt_tokens, completion_tokens)

    def get_cache_info(self) -> Dict[str, Any]:
        """Get cache information"""
        return {
            "cache_size": len(self.cache),
            "models_count": len(self.models),
            "last_fetch": self.last_fetch_time.isoformat() if self.last_fetch_time else None,
            "cache_ttl": self.cache.ttl,
            "max_cache_size": self.cache.maxsize,
            "cache_file": str(self.cache_file),
            "cache_file_exists": self.cache_file.exists()
        }

    def clear_cache(self):
        with self._shared_lock:
            self._shared.pop(str(self.cache_file), None)
        """Clear the cache"""
        self.cache.clear()
        self.models.clear()
        self.last_fetch_time = None

        # Also remove file cache
        try:
            if self.cache_file.exists():
                self.cache_file.unlink()
                logger.info("Removed file cache")
        except Exception as e:
            logger.warning(f"Failed to remove file cache: {e}")

        logger.info("Models cache cleared")

    def get_models_summary(self) -> Dict[str, Any]:
        """Get summary of available models"""
        if not self.models:
            return {"error": "No models loaded"}

        # Count by provider
        provider_counts = {}
        for model in self.models.values():
            provider_counts[model.provider] = provider_counts.get(model.provider, 0) + 1

        # Price ranges
        prices = [model.pricing.prompt_price for model in self.models.values() if model.is_available]

        # Count free models (both prompt and completion prices are 0)
        free_models = [m for m in self.models.values()
                      if m.is_available and m.pricing.prompt_price == 0.0 and m.pricing.completion_price == 0.0]

        return {
            "total_models": len(self.models),
            "available_models": len([m for m in self.models.values() if m.is_available]),
            "providers": provider_counts,
            "price_range": {
                "min": min(prices) if prices else 0,
                "max": max(prices) if prices else 0,
                "avg": sum(prices) / len(prices) if prices else 0
            },
            "free_models_count": len(free_models),
            "budget_models_count": len(self.get_budget_models()),
            "premium_models_count": len(self.get_premium_models()),
            "last_updated": self.last_fetch_time.isoformat() if self.last_fetch_time else None
        }

# Example usage
async def example_models_cache():
    """Example usage of ModelsCache"""
    import os

    api_key = os.getenv("OPENROUTER_API_KEY")
    if not api_key:
        print("Please set OPENROUTER_API_KEY environment variable")
        return

    # Initialize cache
    cache = ModelsCache(api_key=api_key, cache_ttl=86400)  # 24 hours

    try:
        # Fetch models
        models = await cache.fetch_models()
        print(f"Fetched {len(models)} models")

        # Get summary
        summary = cache.get_models_summary()
        print(f"Summary: {summary}")

        # Get free models
        free_models = cache.get_free_models()
        print(f"Free models: {len(free_models)}")
        for model in free_models[:5]:  # Show first 5
            print(f"  - {model.name} ({model.provider})")

        # Get budget models
        budget_models = cache.get_budget_models(max_price=0.5)
        print(f"Budget models (≤$0.5/1M tokens): {len(budget_models)}")

        # Search for coding models
        coding_models = cache.search_models("code")
        print(f"Coding models: {len(coding_models)}")
        for model in coding_models[:3]:
            print(f"  - {model.name}: ${model.pricing.prompt_price}/1M tokens")

        # Estimate cost
        model_id = "openai/gpt-5.6-luna"
        cost = cache.get_model_cost_estimate(model_id, 1000, 500)
        print(f"Cost for {model_id} (1000 input + 500 output tokens): ${cost:.6f}")

    except Exception as e:
        print(f"Error: {e}")

if __name__ == "__main__":
    asyncio.run(example_models_cache())
