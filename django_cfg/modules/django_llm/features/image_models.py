"""Single source of truth for OpenRouter image-capable model intents."""
from __future__ import annotations

from ..catalog.defaults import IMAGE_MODELS

NANO_BANANA_MODELS: dict[str, str] = dict(IMAGE_MODELS)


def resolve_image_model(*, model: str | None = None, quality: str | None = None) -> str:
    if model:
        return model
    selected = quality or "balanced"
    selected = "premium" if selected == "best" else selected
    if selected not in NANO_BANANA_MODELS:
        raise ValueError(
            f"unknown image quality {quality!r}; expected fast, balanced, premium/best"
        )
    return NANO_BANANA_MODELS[selected]
