"""Which model the MCP agent runs on."""

from __future__ import annotations

from typing import Any


def agent_model(config: Any = None) -> str:
    """The configured `llm_model`, else the first model of the task `mcp_agent`."""
    from django_cfg.modules.django_llm.catalog.tasks import get_task_models

    return getattr(config, "llm_model", None) or get_task_models("mcp_agent")[0]
