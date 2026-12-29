"""Every name that `django_llm` exports. `__init__.py` loads this file when the first of them is asked for: `catalog` is used by processes that
have neither Django nor an LLM SDK. Add a name here and in `__init__.__all__`.
"""

from typing import TYPE_CHECKING

# Host integration seam — provider keys, telegram alerter, the django
# config object. Exposed so callers that want to bypass the clients
# (rare) can still read API keys from the same place clients do.
from ._integration import BaseCfgModule, get_api_keys
from .config import LLMConfig, reset_config, set_config, set_notification_handler

# Core primitives — used directly by apps that prepare bytes / track
# lifecycles without going through a client.
from .core.errors import (
    LLMBudgetError, LLMBudgetLedgerUnavailable, LLMPurposeBudgetSpent, LLMPurposePaused, LLMTruncationError,
    LLMValidationError,
)

# Governance — who a call is for (purpose) and whether it may spend now (pause).
from .governance import Admission, admit, current_purpose, llm_purpose
from .core.image_io import (
    EDIT_MAX_SIDE,
    EDIT_MAX_SIDE_BY_QUALITY,
    VISION_MAX_SIDE,
    compress_image,
    load_image,
)
from .core.image_meta import MetadataReport
from .core.image_meta import inspect as inspect_image_metadata
from .core.image_meta import strip as strip_image_metadata
from .core.job_status import LLMJobStatus

# Catalog — model registry + role taxonomy.
from .catalog import ModelRole

# Storage — local L1 cache wrapper.
from .storage import LLMCache

# Provider abstraction.
from .providers import (
    PROVIDER_BASE_URLS,
    REASONING_MIN_MAX_TOKENS,
    LLMProvider,
    is_reasoning_model,
    min_max_tokens_for,
)

# Routing — cascade engine + presets (sync + async twins + fan-out).
from .routing import (
    LLMRouter,
    LLMRouterError,
    aclassify,
    achat_with_tools,
    aescalate,
    aextract,
    aextract_chat,
    chat_with_tools,
    classify,
    classify_many,
    escalate,
    extract,
    extract_chat,
    extract_chat_bulk,
    extract_many,
)

# Client + features.
from .client import LLMClient
from .features.humanize import HumanizeResult, analyze as analyze_text_style
from .features.image_edit import (
    DEFAULT_EDIT_MODEL,
    DEFAULT_MODEL_QUALITY,
    IMAGE_EDIT_MODELS,
    AspectRatio,
    CompositeImageEditRequest,
    ImageEditClient,
    ImageEditError,
    ImageEditReference,
    ImageEditReferenceRole,
    ImageEditRequest,
    ImageEditResponse,
    ImageEditTransportMode,
    ImageResolution,
    ModelQuality,
    NoImageReturnedError,
    OutputQuality,
    build_composite_image_api_payload,
    build_composite_payload,
    build_image_api_payload,
    build_payload,
    edit_many,
    extract_image_api_bytes,
    extract_image_bytes,
    extract_text,
    resolve_model,
    sanitize_edit_prompt,
)
from .features.image_gen import (
    GeneratedImage,
    ImageGenerationError,
    ImageGenClient,
    ImageGenRequest,
    ImageGenResponse,
    NoImageGeneratedError,
)
from .features.image_input import (
    ALLOWED_IMAGE_MIMES,
    ImageInputError,
    ImageInputSource,
    NormalizedImageInput,
    normalize_image_input,
)
from .features.translator import DjangoTranslator, TranslationError
from .features.video_gen import (
    BYTEPLUS_MODELARK_BASE_URL,
    BytePlusSeedanceClient,
    MediaReference,
    MediaReferenceKind,
    MediaReferenceRole,
    OpenRouterVideoGenClient,
    SeedanceGenerationRequest,
    SeedanceJob,
    SeedanceJobStatus,
    SeedanceModel,
    SeedanceModelFamily,
    SeedanceRatio,
    SeedanceResolution,
    SeedanceResult,
    SeedanceUsage,
    VideoFrameImage,
    VideoFrameType,
    VideoGenerationError,
    VideoGenerationFailedError,
    VideoGenerationHTTPError,
    VideoGenerationTimeoutError,
    VideoGenEstimate,
    VideoGenJob,
    VideoGenRequest,
    VideoGenResult,
    VideoImageURL,
    VideoJobStatus,
    VideoModelCapability,
    VideoOutputSpec,
    VideoPricingUnavailableError,
    VideoTransportSecurityError,
    VideoUsage,
    compile_byteplus_seedance_request,
)
from .features.vision import VisionClient, aread_image_text

# Embeddings — the single embedding entry point for apps. Two ready
# methods (fast / quality), both 1536-dim, real OpenAI/OpenRouter path.
from .features.embeddings import (
    EMBEDDING_DIMENSIONS,
    FAST_MODEL as EMBEDDING_FAST_MODEL,
    QUALITY_MODEL as EMBEDDING_QUALITY_MODEL,
    embed_fast,
    embed_fast_many,
    embed_quality,
    embed_quality_many,
    embed_response,
    embed_text,
    embed_texts,
)
from .core.types import EmbeddingResponse
from .embeddings import MOCK_WARNING, OpenRouterEmbedder, is_mock_embedding

# Structured-output repair — exposed for callers that drive their own
# ``chat_completion`` loop and want the same parse→repair→re-validate
# ladder ``LLMRouter.parse`` uses internally.
from .structured.repair import parse_into_schema

# Task methods — name the JOB, never the model (`from ... import tasks`).
from . import tasks
from .catalog.tasks import get_task_models, set_task_models
from .tasks import TaskResult

if TYPE_CHECKING:
    from .core.types import ChatCompletionResponse


# ── Convenience functions ────────────────────────────────────────────


def chat_completion(
    messages: list,
    model: str | None = None,
    temperature: float = 0.7,
    max_tokens: int | None = None,
    *,
    purpose: str | None = None,
) -> "ChatCompletionResponse":
    """Send chat completion using LLMClient. Returns a
    ``ChatCompletionResponse`` (use ``.content`` / ``.tokens_used`` /
    ``.cost_usd``), not a dict."""
    return LLMClient().chat_completion(
        messages=messages,
        model=model,
        temperature=temperature,
        max_tokens=max_tokens,
        purpose=purpose,
    )


def translate_text(
    text: str,
    target_language: str = "en",
    source_language: str = "auto",
    fail_silently: bool = False,
    *,
    purpose: str | None = None,
) -> str:
    """Translate text using the auto-configured translator."""
    return DjangoTranslator().translate(
        text=text,
        target_language=target_language,
        source_language=source_language,
        fail_silently=fail_silently,
        purpose=purpose,
    )


def translate_json(
    data: dict,
    target_language: str = "en",
    source_language: str = "auto",
    fail_silently: bool = False,
    *,
    purpose: str | None = None,
) -> dict:
    """Translate JSON object using the auto-configured translator."""
    return DjangoTranslator().translate_json(
        data=data,
        target_language=target_language,
        source_language=source_language,
        fail_silently=fail_silently,
        purpose=purpose,
    )


def get_available_models() -> list:
    """Every model in the client's catalogue (``OpenRouterModel`` entries), whatever its price."""
    return LLMClient().get_models_by_price()
