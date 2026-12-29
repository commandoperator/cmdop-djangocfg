"""What the models cost, in one place, with the day it was read. The router's public list, https://openrouter.ai/api/v1/models.

This is what a chat with a task counts when the provider reports no cost, and what the table of tasks shows. The router spreads a model over
several providers, so a bill may differ a little. Read all of them again and move `CHECKED` when a chain changes.
"""

from __future__ import annotations

from typing import Final, Mapping

CHECKED: Final = "2026-12-29"

#: USD per million tokens as `input` and `output`; a speech model costs `audio_hour`, USD per hour of sound.
PriceRow = Mapping[str, float]

PRICES: Final[Mapping[str, PriceRow]] = {
    "google/gemini-2.5-flash-lite": {"input": 0.10, "output": 0.40},
    "google/gemini-3.1-flash-lite": {"input": 0.25, "output": 1.50},
    "google/gemini-3.5-flash-lite": {"input": 0.30, "output": 2.50},
    "google/gemini-3.5-flash": {"input": 1.50, "output": 9.00},
    "google/gemini-3.8-flash": {"input": 0.825, "output": 4.125},
    "google/gemma-3-12b-it": {"input": 0.05, "output": 0.15},
    "openai/gpt-4o-mini": {"input": 0.15, "output": 0.60},
    "openai/gpt-4.1-mini": {"input": 0.40, "output": 1.60},
    "openai/gpt-6.1-terra": {"input": 1.00, "output": 5.00},
    "openai/gpt-5.6-luna": {"input": 0.20, "output": 1.20},
    "openai/gpt-6-luna": {"input": 0.10, "output": 0.50},
    "anthropic/claude-sonnet-4.6": {"input": 3.00, "output": 15.00},
    "meta-llama/llama-3.3-70b-instruct": {"input": 0.59, "output": 0.79},
    "moonshotai/kimi-k3.1-pro": {"input": 0.30, "output": 8.00},
    "moonshotai/kimi-k2.6": {"input": 0.65, "output": 3.41},
    "minimax/minimax-m4": {"input": 0.80, "output": 3.10},
    "mistralai/mistral-large-4-0": {"input": 0.70, "output": 2.10},
    "deepseek/deepseek-v4.1-flash": {"input": 0.05, "output": 0.24},
    "deepseek/deepseek-v4-flash": {"input": 0.09, "output": 0.18},
    "qwen/qwen3.5-flash-02-23": {"input": 0.065, "output": 0.26},
    "qwen/qwen3.8-omni-flash": {"input": 0.15, "output": 0.47},
    "openai/text-embedding-3-small": {"input": 0.02, "output": 0.0},
    "openai/text-embedding-3-large": {"input": 0.13, "output": 0.0},
    "microsoft/mai-transcribe-2": {"audio_hour": 0.10},
    "elevenlabs/scribe-v3": {"audio_hour": 0.20},
}


def read_price(value: Mapping[str, object]) -> dict[str, float]:
    """A price somebody wrote by hand: `input` and `output`, or `audio_hour`. Raises `ValueError` for anything else."""
    if set(value) not in ({"input", "output"}, {"audio_hour"}):
        raise ValueError('a price is {"input": ..., "output": ...}, USD per million tokens, or {"audio_hour": ...}')
    if any(type(amount) not in (int, float) or not 0 <= amount < float("inf") for amount in value.values()):
        raise ValueError("a price is a number of USD, 0 or more")
    return {name: float(amount) for name, amount in value.items()}  # type: ignore[arg-type]


__all__ = ["CHECKED", "PRICES", "PriceRow", "read_price"]
