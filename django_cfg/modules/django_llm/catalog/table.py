"""The table of all tasks for a person to read: `manage.py llm_tasks`, and the same one in `@docs/model-choice.md`."""

from __future__ import annotations

from .lifecycle import announced_end
from .prices import CHECKED
from .tasks import TASKS, TaskSpec, get_task_models, task_policy

COLUMNS = ("Task", "What it is for", "Models, first = primary", "USD per million tokens, in / out", "Data", "Chosen", "Proof", "Override")


def _price(row) -> str:
    if "audio_hour" in row:
        return f"{row['audio_hour']:.2f} per hour of sound"
    return f"{row['input']:g} / {row['output']:g}"


def _model(slug: str) -> str:
    end = announced_end(slug)
    return f"{slug} (its vendor ends it {end})" if end else slug


def _row(spec: TaskSpec) -> tuple[str, ...]:
    data = "nothing kept, no training" if spec.private else "no rule"
    try:
        policy = task_policy(spec.name)
        models, prices, override = policy.models, [_price(policy.prices[slug]) for slug in policy.models], policy.override
    except ValueError as exc:  # nothing configured, a model that ended, or an override without a price: say it in the row
        try:
            models = tuple(get_task_models(spec.name))
        except ValueError:
            models = ()
        prices, override = (["not set"] if spec.kind == "agentic" and not models else [str(exc)]), "yes" if models else ""
    # What was measured or graded is the catalogue's chain, not somebody's override.
    chosen, proof = ("", "chosen by the project") if override else (spec.chosen, spec.proof)
    return spec.name, spec.doc, " -> ".join(map(_model, models)) or "set by the project", "; ".join(prices), data, chosen or "-", proof, override or "-"


def rows() -> list[tuple[str, ...]]:
    return [_row(spec) for spec in TASKS.values()]


def markdown() -> str:
    lines = [COLUMNS, tuple("---" for _ in COLUMNS), *rows()]
    return f"Prices of {CHECKED}.\n\n" + "\n".join("| " + " | ".join(cell.replace("|", "\\|") for cell in line) + " |" for line in lines) + "\n"


__all__ = ["COLUMNS", "markdown", "rows"]
