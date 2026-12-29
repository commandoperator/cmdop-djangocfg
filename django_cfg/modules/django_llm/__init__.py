"""django_cfg.modules.django_llm — single LLM transport surface (framework-neutral).

Every model call funnels through this package: chat, structured
extraction, vision, image generation, image edit, embeddings,
translation. Callers stay thin — they import an ``LLMClient`` /
``LLMRouter`` / ``ImageEditClient`` and let the module own HTTP, auth,
cost, retry, structured-output repair, provider-policy adaptation, and
registry math.

    from django_cfg.modules.django_llm import LLMClient, LLMRouter, ...

Extracted as a standalone package with a single configuration seam:
``django_cfg.modules.django_llm.config`` (explicit arguments, environment fallback, no Django).

# Adding a new public symbol

1. Implement it in the right submodule (``features/``, ``core/``, …).
2. Add it to the appropriate ``from .X import Y`` block in ``_facade.py``.
3. Add the name to ``__all__`` below.
4. Done — ``from django_cfg.modules.django_llm import YourThing`` works.

See ``AGENTS.md`` next to this file for the full contract.
"""

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from ._facade import *  # noqa: F403


def __getattr__(name: str):
    from ..._lazy import resolve

    return resolve(__name__, name)


# ── Public API ───────────────────────────────────────────────────────
# Host shim re-exports every name listed here. Add a new symbol → add
# a name here → it shows up at the host import boundary on next
# Python restart. Do not add private names.

__all__ = [
    # Host integration seam
    "BaseCfgModule",
    "LLMConfig",
    "get_api_keys",
    "reset_config",
    "set_config",
    "set_notification_handler",
    # Governance (purposes, pause)
    "Admission",
    "LLMBudgetError",
    "LLMPurposePaused",
    "LLMPurposeBudgetSpent",
    "LLMBudgetLedgerUnavailable",
    "admit",
    "current_purpose",
    "llm_purpose",
    # Core
    "EDIT_MAX_SIDE",
    "EDIT_MAX_SIDE_BY_QUALITY",
    "LLMJobStatus",
    "LLMTruncationError",
    "LLMValidationError",
    "VISION_MAX_SIDE",
    "compress_image",
    "load_image",
    "parse_into_schema",
    # Catalog
    "ModelRole",
    # Task methods
    "tasks",
    "TaskResult",
    "get_task_models",
    "set_task_models",
    # Storage
    "LLMCache",
    # Providers
    "LLMProvider",
    "PROVIDER_BASE_URLS",
    "REASONING_MIN_MAX_TOKENS",
    "is_reasoning_model",
    "min_max_tokens_for",
    # Routing
    "LLMRouter",
    "LLMRouterError",
    "chat_with_tools",
    "classify",
    "classify_many",
    "escalate",
    "extract",
    "extract_chat",
    "extract_chat_bulk",
    "extract_many",
    "aclassify",
    "achat_with_tools",
    "aescalate",
    "aextract",
    "aextract_chat",
    # Client
    "LLMClient",
    # Image-edit feature
    "AspectRatio",
    "CompositeImageEditRequest",
    "DEFAULT_EDIT_MODEL",
    "DEFAULT_MODEL_QUALITY",
    "IMAGE_EDIT_MODELS",
    "ImageEditClient",
    "ImageEditError",
    "ImageEditReference",
    "ImageEditReferenceRole",
    "ImageEditRequest",
    "ImageEditResponse",
    "ImageEditTransportMode",
    "ImageResolution",
    "ModelQuality",
    "NoImageReturnedError",
    "OutputQuality",
    "build_composite_image_api_payload",
    "build_composite_payload",
    "build_image_api_payload",
    "build_payload",
    "edit_many",
    "extract_image_api_bytes",
    "extract_image_bytes",
    "extract_text",
    "resolve_model",
    "sanitize_edit_prompt",
    # Image-gen feature
    "GeneratedImage",
    "ImageGenerationError",
    "ImageGenClient",
    "ImageGenRequest",
    "ImageGenResponse",
    "NoImageGeneratedError",
    # Shared image-input normalization
    "ALLOWED_IMAGE_MIMES",
    "ImageInputError",
    "ImageInputSource",
    "NormalizedImageInput",
    "normalize_image_input",
    # Vision feature
    "VisionClient",
    "aread_image_text",
    # Video generation feature — the seedance / i2v chain
    "BYTEPLUS_MODELARK_BASE_URL",
    "BytePlusSeedanceClient",
    "MediaReference",
    "MediaReferenceKind",
    "MediaReferenceRole",
    "OpenRouterVideoGenClient",
    "SeedanceGenerationRequest",
    "SeedanceJob",
    "SeedanceJobStatus",
    "SeedanceModel",
    "SeedanceModelFamily",
    "SeedanceRatio",
    "SeedanceResolution",
    "SeedanceResult",
    "SeedanceUsage",
    "VideoFrameImage",
    "VideoFrameType",
    "VideoGenerationError",
    "VideoGenerationFailedError",
    "VideoGenerationHTTPError",
    "VideoGenerationTimeoutError",
    "VideoGenEstimate",
    "VideoGenJob",
    "VideoGenRequest",
    "VideoGenResult",
    "VideoImageURL",
    "VideoJobStatus",
    "VideoModelCapability",
    "VideoOutputSpec",
    "VideoPricingUnavailableError",
    "VideoTransportSecurityError",
    "VideoUsage",
    "compile_byteplus_seedance_request",
    # Humanize feature (tasks.humanize is the entry point; analyze_text_style is the local scorer)
    "HumanizeResult",
    "analyze_text_style",
    # Image metadata (strip is the default on every generated/edited image)
    "MetadataReport",
    "inspect_image_metadata",
    "strip_image_metadata",
    # Translator feature
    "DjangoTranslator",
    "TranslationError",
    # Embeddings — the single embedding entry point for apps
    "EMBEDDING_DIMENSIONS",
    "EMBEDDING_FAST_MODEL",
    "EMBEDDING_QUALITY_MODEL",
    "EmbeddingResponse",
    "OpenRouterEmbedder",
    "MOCK_WARNING",
    "is_mock_embedding",
    "embed_fast",
    "embed_fast_many",
    "embed_quality",
    "embed_quality_many",
    "embed_response",
    "embed_text",
    "embed_texts",
    # Convenience functions
    "chat_completion",
    "translate_text",
    "translate_json",
    "get_available_models",
]
