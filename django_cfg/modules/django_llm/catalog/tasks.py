"""The task table — ONE place that says which models do which job.

A *task* is what a caller wants done (``extract``, ``translate``, ``ocr`` ...).
Callers name the task and never a model; the models live here and in the role
ladders of ``catalog/models.py`` (``_RECOMMENDED``). This file only wires the two
together and owns the override path:

    get_task_models("translate")   # -> ["openai/gpt-5.6-luna", ...]
    task_policy("reply_chat")      # -> .models, .prices, .max_price, .provider (data rules), .model_settings(slug)

Two kinds of entry:

* **role tasks** (``extract``, ``classify``, ``translate``, ``judge``, ``write``,
  ``chat``, ``escalate``, ``reply``, ``reply_chat``, ``help_chat``) point at a ``ModelRole``; the chain is the role's
  ladder in ``catalog/models.py`` (so ``routing.presets`` and the task methods
  can never disagree).
* **plane tasks** (``ocr``, ``transcribe``, ``embed``, ``mcp_agent``, ``site_chat`` ...) have no
  ``ModelRole`` and carry their chain right here. The vision, transcribe and
  embeddings modules derive their defaults FROM these constants.

Override order, first hit wins (all optional, none needed):

1. ``set_task_models(task, [...])``                  runtime / tests
2. Django ``settings.DJANGO_LLM_TASKS``               THE documented per-project place
3. env ``DJANGO_LLM_TASKS`` (JSON) or ``DJANGO_LLM_TASK_<NAME>`` (comma list)
4. the table default below

``DJANGO_LLM_TASKS = {"translate": ["google/gemini-2.5-flash-lite", "openai/gpt-5.6-luna"]}``

A model that ``catalog/prices.py`` does not know brings its price along (``task_policy``, and so a chat, needs one):
``{"reply_chat": [{"model": "vendor/model", "input": 0.3, "output": 1.2}]}``

An override REPLACES the chain (it is the caller's whole ordered ladder). A
retired ``@cf-*`` alias is refused loudly: aliases are gone, slugs are
``vendor/model`` OpenRouter ids.

Pure data layer: imports only ``catalog``; the Django settings read is lazy and
guarded, so the module still works with no Django installed.
"""

from __future__ import annotations

import copy
import json
import logging
import os
import re
import sys
import threading
from dataclasses import dataclass, field
from types import MappingProxyType
from typing import Any, Final, Mapping

from .lifecycle import ensure_active_models
from .models import recommend
from .prices import PRICES, PriceRow, read_price
from .roles import ModelRole

logger = logging.getLogger(__name__)

# -- Plane chains (no ModelRole). The ONLY literal slugs outside catalog/models.py --

#: OCR / image reading. Checked against OpenRouter's catalogue 2026-11-10:
#: `qwen/qwen-2-vl-7b-instruct` and `meta-llama/llama-3.2-11b-vision-instruct`
#: were withdrawn (404), so a default is a dated fact and the rest are fallbacks
#: on other vendors.
OCR_MODELS: Final[tuple[str, ...]] = (
    "google/gemini-2.5-flash-lite",
    "google/gemma-3-12b-it",  # retained nonretiring existing fallback
)

#: Audio transcription: cheapest first, and more than one vendor, because
#: content filters differ by vendor. Bench: `features/transcribe/defaults.py`.
TRANSCRIBE_TIMED_MODELS: Final[tuple[str, ...]] = (
    # Both give times, take expected names and have an endpoint that keeps nothing (OpenRouter's lists, 2026-12-28).
    # Only the first is measured, see `features/transcribe/defaults.py`.
    "microsoft/mai-transcribe-2",  # $0.10 per audio hour
    "elevenlabs/scribe-v3",        # another vendor, about twice the price
)
#: One dictated message in a language nobody named: the text and which language it was.
DICTATE_MODELS: Final[tuple[str, ...]] = (
    "elevenlabs/scribe-v3",        # says how sure it is of the language and takes several hints; not measured by us yet
    "microsoft/mai-transcribe-2",  # another vendor
)
TRANSCRIBE_MODELS: Final[tuple[str, ...]] = (
    "microsoft/mai-transcribe-2",  # speech-to-text, labels the speakers; the rest are chat models without labels
    "qwen/qwen3.8-omni-flash",
    "google/gemini-3.5-flash-lite",
    "google/gemini-3.1-flash-lite",
)

EMBED_FAST_MODELS: Final[tuple[str, ...]] = ("openai/text-embedding-3-small",)
EMBED_QUALITY_MODELS: Final[tuple[str, ...]] = ("openai/text-embedding-3-large",)
EMBEDDING_DIMENSIONS: Final = 1536


# -- What a model needs in a task: request fields as OpenRouter names them, sent to that model alone --

_OFF: Final[Mapping[str, Any]] = {"reasoning": {"enabled": False}}
_LOW: Final[Mapping[str, Any]] = {"reasoning": {"effort": "low"}}
#: The router's default of 2026-12-29 for these models (`reasoning.default_effort` of its public list), and so what a measurement that sent nothing
#: has measured. Written down so that it does not change under a chat.
_MEDIUM: Final[Mapping[str, Any]] = {"reasoning": {"effort": "medium"}}

#: The agent of the MCP module: tools over a project's own data. One model, `DjangoMCPModuleConfig.llm_model` names another.
MCP_AGENT_MODELS: Final[tuple[str, ...]] = ("openai/gpt-5.6-luna",)

#: The assistant of a site: visitors ask, tools look into the site's catalogue.
SITE_CHAT_MODELS: Final[tuple[str, ...]] = ("openai/gpt-5.6-luna", "google/gemini-3.1-flash-lite")

#: Only providers that keep nothing and train on nothing (OpenRouter's `provider` object).
PRIVATE: Final[Mapping[str, Any]] = MappingProxyType({"zdr": True, "data_collection": "deny"})


@dataclass(frozen=True)
class TaskSpec:
    """One row of the table."""

    name: str
    kind: str                                  # structured | text | embedding | vision | audio | agentic
    doc: str
    chosen: str = ""                           # the day the chain was chosen
    proof: str = ""                            # and what speaks for it
    role: ModelRole | None = None              # ladder lives in catalog/models.py
    models: tuple[str, ...] = ()               # plane tasks: the chain itself
    max_tokens: int = 4096                     # default completion budget (reasoning floor is automatic per slug)
    strict_json: bool = False                  # provider-enforced json_schema output
    params: Mapping[str, object] = field(default_factory=dict)
    private: bool = False                      # private text: only providers that keep nothing
    needs: Mapping[str, Mapping[str, Any]] = field(default_factory=dict)  # slug -> request fields that the model needs in this task

    @property
    def provider(self) -> dict[str, Any]:
        """The task's data rules, as OpenRouter's ``provider`` object. Empty when it has none."""
        return dict(PRIVATE) if self.private else {}

    def refuse_looser(self, asked: Mapping[str, Any] | None) -> None:
        """A host may ask the provider for more than the task does, never for less."""
        looser = sorted(name for name, wanted in self.provider.items() if (asked or {}).get(name, wanted) != wanted)
        if looser:
            raise ValueError(f"task {self.name!r} works on private text: provider {', '.join(looser)} cannot be loosened")

    def default_models(self) -> list[str]:
        # These are explicit server-owned agent profiles, not another fallback
        # ladder or an endorsement of a model that has not been qualified.
        if self.kind == "agentic":
            raise ValueError(f"Configure exactly one reviewed model for DJANGO_LLM_TASKS[{self.name!r}]")
        if self.role is not None:
            return recommend(self.role)
        return list(self.models)


_YOURS = "the project names one model that it has tried"

TASKS: Final[Mapping[str, TaskSpec]] = MappingProxyType({
    s.name: s for s in (
        TaskSpec("extract", "structured", "Pull a pydantic schema out of text.", role=ModelRole.EXTRACTION, strict_json=True, max_tokens=4096,
              needs={"openai/gpt-5.6-luna": _OFF},
              chosen="2026-12-29", proof="measured: 8 texts of 7 fields, 51 and 54 of 56, no difference at this size; the first is four times cheaper"),
        TaskSpec("classify", "structured", "Cheap labelling into an enum / small schema.", role=ModelRole.CLASSIFY, strict_json=True, max_tokens=1024,
              needs={"openai/gpt-5.6-luna": _LOW},
              chosen="2026-12-29", proof="measured: languages of short comments 82 and 81 of 84, texts that name their own label 34 and 35 of 36"),
        TaskSpec("translate", "text", "Faithful translation of listing text or UI strings.", role=ModelRole.TRANSLATE, max_tokens=2048,
              needs={"openai/gpt-5.6-luna": _OFF},
              chosen="2026-12-29", proof="measured: 16 texts into 12 languages, two blind judges: 5.00 and 4.75 of 5"),
        TaskSpec("humanize", "text", "Rewrite prose so it stops reading as machine-written; facts preserved, verified.", role=ModelRole.HUMANIZE, max_tokens=4096,
              chosen="2026-12-29", proof="not measured"),
        TaskSpec("judge", "structured", "Adjudication: pick the matching candidate or none, with a reason.", role=ModelRole.JUDGE, strict_json=True, max_tokens=2000,
              chosen="2026-12-10", proof="the second model of before, left alone when the first ended"),
        TaskSpec("write", "structured", "Catalogue copy: localized prose (descriptions, SEO title, meta) written from facts into a schema.",
              role=ModelRole.WRITE, strict_json=True, max_tokens=5000, chosen="2026-11-14", proof="measured: 50 film texts in two languages, 98 % pass"),
        TaskSpec("chat", "text", "General assistant turn / multi-tool chat.", role=ModelRole.TOOL_CHAT, max_tokens=4096,
              chosen="2026-12-29", proof="the first is measured for `reply_chat` only; the second is graded good"),
        # Unlike `chat`, these slots select one concrete model for a ChatKind. No role entry here: preserve TASK_FOR_ROLE and legacy routing.
        TaskSpec("tool_chat_light", "agentic", "Explicit model for bounded, simple multi-step tool workflows.", chosen="", proof=_YOURS),
        TaskSpec("tool_chat_balanced", "agentic", "Explicit model for typical customer/partner multi-step tool workflows.", chosen="", proof=_YOURS),
        TaskSpec("tool_chat_strong", "agentic", "Explicit complex-case opt-in; never automatic escalation.", chosen="", proof=_YOURS),
        TaskSpec("escalate", "text", "Quality-over-cost completion for hard or customer-facing turns.", role=ModelRole.ESCALATION, max_tokens=4096,
              chosen="2026-12-29", proof="the first is measured for `reply_chat` only; the second is graded OK"),
        TaskSpec("reply", "text", "Email reply from private text; used by the agent harness.", role=ModelRole.REPLY, max_tokens=4096, private=True,
              chosen="2026-12-29", proof="the first is measured for `reply_chat` only, the nearest case; the second for this: 12 of 12 drafted, judge 62.5 %"),
        TaskSpec("reply_chat", "text", "A chat with tools that writes to a client from private text; several tool calls in one answer.",
              role=ModelRole.REPLY_CHAT, needs={"openai/gpt-6.1-terra": _MEDIUM, "openai/gpt-5.6-luna": _MEDIUM}, max_tokens=4096, private=True,
              chosen="2026-12-29", proof="measured: 24 turns, 7 hostile, six languages, two blind judges: 4.43 and 4.48 of 5, none and 8 of 48 ended badly"),
        TaskSpec("help_chat", "text", "A help assistant: short answers in the person's language from the text it is given (about 10,000 tokens in, "
                 "600 out), price lists followed exactly.", role=ModelRole.HELP_CHAT, needs={"openai/gpt-5.6-luna": _MEDIUM}, max_tokens=2000, private=True,
              chosen="2026-12-29", proof="measured: 20 questions in nine languages, three runs: 0 of 60 in the wrong language, two blind judges 5.00 and 4.90 of 5; the second 4.78 and 4.65"),
        TaskSpec("site_chat", "text", "The assistant of a public site: finds things in its catalogue with tools and answers in the visitor's language.",
              models=SITE_CHAT_MODELS, needs={"openai/gpt-5.6-luna": _MEDIUM}, max_tokens=4096, private=True,
              chosen="2026-12-30", proof="measured by two projects with their own tools: 42 questions in four languages, two runs, 0 of 84 in the wrong language, prices from tools 83 of 84; the second model is not measured with tools"),
        TaskSpec("mcp_agent", "text", "The agent of the MCP module: answers with the tools of the project.", models=MCP_AGENT_MODELS, max_tokens=4096,
              chosen="2026-12-29", proof="what OpenAI names as successor of the one before; measured for `reply_chat` only"),
        TaskSpec("ocr", "vision", "Text of an image held in memory.", models=OCR_MODELS, max_tokens=1500,
              chosen="2026-12-10", proof="in use, not measured"),
        TaskSpec("transcribe_timed", "audio", "Speech to text with the time of each sentence (features.transcribe.recording): speech models only.",
              models=TRANSCRIBE_TIMED_MODELS, private=True, chosen="2026-12-28", proof="only the first is measured"),
        TaskSpec("dictate", "audio", "One dictated message and the language it is in (agent.chat.dictation): speech models only.",
              models=DICTATE_MODELS, private=True, chosen="2026-12-29", proof="not measured for short speech"),
        TaskSpec("transcribe", "audio", "Speech to text: a diarizing STT model first, then chat models that accept input_audio.",
              models=TRANSCRIBE_MODELS, chosen="2026-12-28", proof="measured, see `features/transcribe/defaults.py`"),
        TaskSpec("embed", "embedding", "Default embedding, 1536-dim.", models=EMBED_FAST_MODELS, params={"dimensions": EMBEDDING_DIMENSIONS},
              chosen="2026-11-10", proof="never changes by itself: all stored vectors would have to be made anew"),
        TaskSpec("embed_quality", "embedding", "High-precision embedding, 1536-dim.", models=EMBED_QUALITY_MODELS, params={"dimensions": EMBEDDING_DIMENSIONS},
              chosen="2026-11-10", proof="never changes by itself, like `embed`"),
    )
})

#: Reverse map used by `LLMRouter.for_role`, so the legacy role entry points
#: (`routing.presets`) honour the same overrides as the task methods.
TASK_FOR_ROLE: Final[Mapping[ModelRole, str]] = MappingProxyType({
    s.role: s.name for s in TASKS.values() if s.role is not None
})

# -- Overrides ------------------------------------------------------------------


@dataclass(frozen=True)
class _Chain:
    models: list[str]
    prices: Mapping[str, PriceRow] = field(default_factory=dict)  # those that came with the override
    override: str = ""                                            # where it was set; empty = the table


_runtime: dict[str, _Chain] = {}
_lock = threading.Lock()


def _slug_and_price(task: str, item: object) -> tuple[str, PriceRow | None]:
    """``"vendor/model"``, or ``{"model": "vendor/model", "input": 0.3, "output": 1.2}`` for one that the catalogue has no price for."""
    if not isinstance(item, Mapping):
        return str(item).strip(), None
    price = {name: value for name, value in item.items() if name != "model"}
    try:
        return str(item.get("model") or "").strip(), read_price(price) if price else None
    except ValueError as exc:
        raise ValueError(f"DJANGO_LLM_TASKS[{task!r}]: {item.get('model')!r}: {exc}") from None


def _read(task: str, value: object, override: str) -> _Chain:
    """``"a, b"`` or ``["a", {"model": "b", "input": .., "output": ..}]`` -> a validated chain."""
    if isinstance(value, str):
        value = value.replace(";", ",").split(",")
    elif isinstance(value, Mapping):
        value = [value]
    elif not isinstance(value, (list, tuple)):
        raise ValueError(
            f"DJANGO_LLM_TASKS[{task!r}] must be a list of slugs or a comma string, got {type(value).__name__}"
        )
    items = [_slug_and_price(task, item) for item in value]
    chain = [slug for slug, _ in items if slug]
    if not chain:
        raise ValueError(f"DJANGO_LLM_TASKS[{task!r}] is empty")
    for slug in chain:
        if slug.startswith("@") or "/" not in slug:
            raise ValueError(
                f"DJANGO_LLM_TASKS[{task!r}]: {slug!r} is not an OpenRouter slug "
                f"('vendor/model'); the @cf-* aliases were retired 2026-11-10"
            )
    if TASKS[task].kind == "agentic":
        # Preserve the monetary boundary's concrete vendor/model contract.
        # Do not deduplicate a multi-entry override into an apparent singleton.
        if len(chain) != 1 or not re.fullmatch(r"[A-Za-z0-9._-]+/[A-Za-z0-9._-]+", chain[0]) or chain[0].startswith("openrouter/"):
            raise ValueError(f"DJANGO_LLM_TASKS[{task!r}] requires exactly one concrete reviewed vendor/model slug")
    ensure_active_models(chain)
    return _Chain(list(dict.fromkeys(chain)), {slug: price for slug, price in items if price is not None}, override)


def _settings_overrides() -> Mapping[str, object]:
    """``settings.DJANGO_LLM_TASKS`` if Django is importable and configured, else {}.

    The one lazy touch of Django in the transport plane; guarded so a Django-less
    process (a script, a test) just gets no override, and is not made to load it.
    """
    if "django.conf" not in sys.modules and not os.environ.get("DJANGO_SETTINGS_MODULE"):
        return {}
    try:
        from django.conf import settings  # noqa: PLC0415

        value = getattr(settings, "DJANGO_LLM_TASKS", None)
    except Exception:  # noqa: BLE001 - not installed / settings not configured
        return {}
    return value if isinstance(value, Mapping) else {}


def _env_override(task: str) -> object | None:
    per_task = os.environ.get(f"DJANGO_LLM_TASK_{task.upper()}")
    if per_task:
        return per_task
    raw = os.environ.get("DJANGO_LLM_TASKS")
    if raw:
        try:
            data = json.loads(raw)
        except ValueError:
            logger.error("DJANGO_LLM_TASKS env is not valid JSON; ignored")
            return None
        if isinstance(data, dict):
            return data.get(task)
    return None


def set_task_models(task: str, models: list[str | Mapping[str, Any]] | str | None) -> None:
    """Override (or, with ``None``, clear the override of) ``task`` for this process. Same forms as ``DJANGO_LLM_TASKS``."""
    get_task_spec(task)
    with _lock:
        if models is None:
            _runtime.pop(task, None)
        else:
            _runtime[task] = _read(task, models, "runtime")


def reset_task_overrides() -> None:
    """Drop every runtime override (tests)."""
    with _lock:
        _runtime.clear()


def get_task_spec(task: str) -> TaskSpec:
    try:
        return TASKS[task]
    except KeyError:
        raise KeyError(f"unknown LLM task {task!r}; known: {', '.join(sorted(TASKS))}") from None


def chat_task(task: str) -> TaskSpec:
    """The row of a task that a chat can run on. Reads no settings, so a config may ask while it is being loaded."""
    spec = TASKS.get(task)
    if spec is None or spec.kind not in ("text", "agentic"):
        fit = ", ".join(sorted(s.name for s in TASKS.values() if s.kind in ("text", "agentic")))
        raise ValueError(f"{task!r} is no task for a chat; these are: {fit}")
    return spec


def _chain(task: str) -> _Chain:
    spec = get_task_spec(task)
    with _lock:
        found = _runtime.get(task)
    if found is None:
        where, configured = "settings", _settings_overrides().get(task)
        if configured is None:
            where, configured = "environment", _env_override(task)
        found = _Chain(spec.default_models()) if configured is None else _read(task, configured, where)
    ensure_active_models(found.models)
    return found


def get_task_models(task: str) -> list[str]:
    """The ordered OpenRouter slug chain for ``task``: override, else table default."""
    return list(_chain(task).models)


@dataclass(frozen=True)
class TaskPolicy:
    """Everything a caller needs for one task. Plain data: usable without Django and without an SDK."""

    task: str
    models: tuple[str, ...]              # primary first, override applied
    prices: Mapping[str, PriceRow]       # for exactly these models: `input` and `output`, USD per million tokens (speech: `audio_hour`)
    override: str = ""                   # "settings", "environment" or "runtime"; empty = the catalogue's own chain

    @property
    def max_price(self) -> dict[str, float]:
        """The most that any model of the chain costs: what a call is counted at when nobody knows which one answered."""
        return {name: max(row.get(name, 0.0) for row in self.prices.values()) for row in self.prices.values() for name in row}

    @property
    def provider(self) -> dict[str, Any]:
        """OpenRouter's ``provider`` object of the task (``zdr``, ``data_collection``). Send it with every request; empty = no rules."""
        return get_task_spec(self.task).provider

    def model_settings(self, slug: str) -> dict[str, Any]:
        """What ``slug`` needs in this task, as arguments of a request: ``{"extra_body": {"reasoning": ...}}``, or ``{}``.

        The OpenAI SDK's ``create(**...)`` takes them as they are, and so does ``model_settings`` of pydantic-ai. The data rules are not in it.
        """
        needs = get_task_spec(self.task).needs.get(slug)
        return {"extra_body": copy.deepcopy(dict(needs))} if needs else {}


def task_policy(task: str) -> TaskPolicy:
    """Models, prices, data rules and model settings of ``task``.

        policy = task_policy("reply_chat")
        body = {"provider": policy.provider, **policy.model_settings(policy.models[0]).get("extra_body", {})}

    Raises ``ValueError`` when an override names a model that nobody has a price for.
    """
    chain = _chain(task)
    known = {**PRICES, **chain.prices}
    for slug in chain.models:
        if slug not in known:
            raise ValueError(
                f"DJANGO_LLM_TASKS[{task!r}]: the catalogue has no price for {slug!r}. Write it with the model, USD per million tokens: "
                f'{{"model": "{slug}", "input": ..., "output": ...}}'
            )
    return TaskPolicy(task, tuple(chain.models), {slug: dict(known[slug]) for slug in chain.models}, chain.override)


def task_chain_for_role(role: ModelRole) -> list[str]:
    """Chain for a role, honouring the task override (``LLMRouter.for_role`` uses this)."""
    task = TASK_FOR_ROLE.get(role)
    return get_task_models(task) if task else recommend(role)


__all__ = [
    "DICTATE_MODELS", "EMBEDDING_DIMENSIONS", "EMBED_FAST_MODELS", "EMBED_QUALITY_MODELS", "MCP_AGENT_MODELS", "OCR_MODELS",
    "TASKS", "TASK_FOR_ROLE", "TRANSCRIBE_MODELS", "TRANSCRIBE_TIMED_MODELS", "TaskPolicy", "TaskSpec",
    "chat_task", "get_task_models", "get_task_spec", "reset_task_overrides", "set_task_models", "task_chain_for_role", "task_policy",
]
