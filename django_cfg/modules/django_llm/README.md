# Django LLM

The LLM engine shipped in `django-cfg`. Import it from
`django_cfg.modules.django_llm`; there is no separately maintained
product source mirror. The published package version and engine version
are independent (2.4.159 / 1.16.0 as of 2026-12-05).

## Choose the existing entry point

| Need | Use |
|---|---|
| Structured extraction, classification, writing, translation, OCR, embeddings, transcription | `tasks` facade; [task methods](@docs/task-methods.md) |
| Explicit text completion or a reviewed model chain | `LLMClient` or `LLMRouter` |
| Image analysis, generation/edit, video or media delivery | Existing typed clients in `features/` and `media/` |
| Persisted streaming chat and multi-step tools | [Chat Harness](agent/chat/@docs/README.md); optional ready app |
| Local document retrieval | [Knowledge integration](agent/chat/@docs/chat-knowledge.md); optional native database app |
| Finite paid chat allocation | [Monetary admission](agent/chat/@docs/monetary-admission.md) |

```python
from django_cfg.modules.django_llm import get_task_models, tasks

# Read configured model selection without inference.
models = get_task_models("extract")

# With a separately configured and authorized provider:
# result = tasks.extract(MySchema, text)
# result.value, result.model, result.usage
```

Prefer naming the task to hard-coding a model in a business service.
The task table owns model-selection policy; explicit model chains remain
available where the actual API supports them. `tasks.chat` is a text
completion, not a persisted agent loop.

## Architecture and ownership

The transport and agent planes share one engine. The root facade does
not eagerly import the agent runtime. Generic execution, storage
contracts, provider boundaries and typed events belong here. Product
entities, conversation associations, business grants, tools, knowledge
selection, prompts, actions and UI belong to the host. Reuse existing
hooks; a consumer feature is not automatically a framework feature.

Read the [engineering index](@docs/README.md) for current architecture,
the provider/configuration seams and test evidence. [AGENTS.md](AGENTS.md)
is the mandatory contributor entrypoint. Historical audits and model
experiments are explicitly indexed as such, not required reading.

## Release and operation

Develop in the canonical package and use its normal release procedure.
Consumers install the verified wheel, refresh the actual runtime and
run their own gates. Do not copy source into a product, assume a changed
configuration has reached every worker, or enable a paid model path from
a catalogue entry alone. See the root repository entrypoint for release
ownership and the public docs for supported configuration.
