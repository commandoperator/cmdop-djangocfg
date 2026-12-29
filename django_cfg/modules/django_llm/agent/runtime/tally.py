"""`UsageTally`: the tokens of the model requests that finished, counted as they finish.

A run's authoritative usage arrives with its last event. A run that is cancelled, cut off by a disconnect or failed late never gets
there, and the tokens it already paid for would book as zero. The tally is filled by `capabilities.usage_tally` after every completed
request, and the driver reads it when a run ends without usage. A request cut off mid-stream reported nothing and is not counted.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass
class UsageTally:
    input_tokens: int = 0
    output_tokens: int = 0
    requests: int = 0
    cost: float | None = None  # what the requests cost, as far as they said it
    reported_usd: float | None = None  # what the provider itself reported (`cost.note_reported`), and the tokens it covers
    reported_input_tokens: int = 0
    reported_output_tokens: int = 0
    model: str = ""  # the slug that served the newest request (through a fallback chain: the one that won)

    def add(self, input_tokens: int | None, output_tokens: int | None, model: str = "", cost: Any = None) -> None:
        self.input_tokens += int(input_tokens or 0)
        self.output_tokens += int(output_tokens or 0)
        self.requests += 1
        if cost is not None:
            self.cost = (self.cost or 0.0) + float(cost)
        if model:
            self.model = model

    def add_usage(self, usage: Any, model: str = "") -> None:
        """One finished request, with what its provider reported."""
        self.add(getattr(usage, "input_tokens", 0), getattr(usage, "output_tokens", 0), model, getattr(usage, "cost", None))
        reported = getattr(usage, "reported_usd", None)
        if reported is not None:
            self.reported_usd = (self.reported_usd or 0.0) + reported
            self.reported_input_tokens += usage.reported_input_tokens
            self.reported_output_tokens += usage.reported_output_tokens
