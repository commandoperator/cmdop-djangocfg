"""Models that are a default outside the task table, and the list of every default there is.

A model name written anywhere else in django-cfg must be in `default_models()` (`tests/test_default_models.py`): that list is what the
live check of shutdown dates asks about (`tests/contracts/test_catalogue_dates.py`), so a default that is missing here ends unnoticed.
"""

from __future__ import annotations

from typing import Final, Mapping

from .tasks import MCP_AGENT_MODELS, TASKS

#: A text call that names no model, and a chat (`ChatConfig.models`).
TEXT_MODEL: Final = "openai/gpt-5.6-luna"
#: What such a call sends beside it (a chat does not: it leaves room for thinking).
TEXT_NEEDS: Final[Mapping[str, Mapping[str, bool]]] = {"reasoning": {"enabled": False}}
#: The task `mcp_agent`. An override applies through `get_task_models("mcp_agent")`, not here.
MCP_AGENT_MODEL: Final = MCP_AGENT_MODELS[0]
#: Looking at a picture. `None` in the presets means the cheapest of the live catalogue.
VISION_MODEL: Final = "google/gemini-2.5-flash-lite"
VISION_BALANCED_MODEL: Final = "google/gemini-3.5-flash"  # 2.5-flash withdrawn from OpenRouter 2026-12-01
VISION_BEST_MODEL: Final = "openai/gpt-6.1-terra"  # 1.00 / 5.00; gpt-4o (2.50 / 10.00) ends on 14 January 2027. Not measured on pictures by us
#: Chat models that take a sound file as it is.
AUDIO_INPUT_MODELS: Final[tuple[str, ...]] = ("qwen/qwen3.8-omni-flash", "google/gemini-3.1-flash-lite")

#: Drawing. `fast` is the DEFAULT every caller lands on, so it has to be the cheapest
#: model that still produces an image — not merely a fast one. Measured against
#: the router catalogue 2026-08-30: lite bills 0.00150/1M completion against
#: 2.5-flash-image's 0.00250, and carries double the context (65536 vs 32768).
#: An image already costs ~44 chat turns, so the default tier is where the
#: money is; anything better is a deliberate ask by the caller.
#: `balanced` and `premium` are the released names: the router withdraws both
#: `-preview` names on 2026-12-28. Same models, same prices (checked 2026-12-24).
IMAGE_MODELS: Final[Mapping[str, str]] = {
    "fast": "google/gemini-3.1-flash-lite-image",
    "balanced": "google/gemini-3.1-flash-image",
    "premium": "google/gemini-3-pro-image",
}


def default_models() -> dict[str, str]:
    """Every model django-cfg calls when nobody chose one, and what for."""
    found = {
        TEXT_MODEL: "text and chat", MCP_AGENT_MODEL: "MCP agents", VISION_MODEL: "vision", VISION_BALANCED_MODEL: "vision balanced",
        VISION_BEST_MODEL: "vision best",
    }
    found |= {model: "sound in a chat" for model in AUDIO_INPUT_MODELS}
    found |= {model: f"image {quality}" for quality, model in IMAGE_MODELS.items()}
    for name, spec in TASKS.items():
        if spec.kind != "agentic":  # those have no default: the project names one
            found |= {model: f"task {name}" for model in spec.default_models()}
    return found


__all__ = [
    "AUDIO_INPUT_MODELS", "IMAGE_MODELS", "MCP_AGENT_MODEL", "TEXT_MODEL", "TEXT_NEEDS", "VISION_BALANCED_MODEL", "VISION_BEST_MODEL", "VISION_MODEL",
    "default_models",
]
