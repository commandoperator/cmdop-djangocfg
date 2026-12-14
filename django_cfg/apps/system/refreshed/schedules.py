"""Which refresh jobs django-cfg schedules for a project, and how it says so.

Registered through ``DjangoRQConfig.get_all_schedules()`` (opt-out: ``django_rq.refreshed_data_schedules=False``).
``check`` lists them (django_cfg.I061) and warns when django_rq is off (django_cfg.W061).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, List

LLM_REFRESH_INTERVAL_S = 6 * 3600
EDGE_REFRESH_INTERVAL_S = 24 * 3600


@dataclass(frozen=True)
class RefreshJob:
    name: str  # the management command that does the same by hand
    func: str
    interval: int
    description: str

    def label(self) -> str:
        hours = self.interval // 3600
        return f"{self.name} every {hours} h"


def _has_openrouter_key() -> bool:
    try:
        from django_cfg.modules.django_llm._integration import get_api_keys

        return bool(get_api_keys().get("openrouter"))
    except Exception:  # noqa: BLE001
        return False


def _trusts_cloudflare(config: Any) -> bool:
    edge = getattr(config, "edge", None)
    return getattr(edge, "trust", "cloudflare") == "cloudflare"


def needed_jobs(config: Any) -> List[RefreshJob]:
    """The refreshes this project needs: the LLM catalogue with an OpenRouter key, the ranges with Cloudflare trust."""
    jobs: List[RefreshJob] = []
    if _has_openrouter_key():
        jobs.append(RefreshJob(
            "llm_models_refresh", "django_cfg.apps.system.refreshed.tasks.refresh_llm_models",
            LLM_REFRESH_INTERVAL_S, "Refresh the OpenRouter price catalogue (django-cfg)",
        ))
    if _trusts_cloudflare(config):
        jobs.append(RefreshJob(
            "cfg_edge_ranges --refresh", "django_cfg.apps.system.refreshed.tasks.refresh_edge_ranges",
            EDGE_REFRESH_INTERVAL_S, "Refresh Cloudflare's edge ranges (django-cfg)",
        ))
    return jobs


def get_rq_schedules(config: Any) -> list:
    """RQ schedule entries for ``needed_jobs`` (empty when the project opted out)."""
    from django_cfg.models.django.django_rq import RQScheduleConfig

    rq = getattr(config, "django_rq", None)
    if rq is None or not getattr(rq, "refreshed_data_schedules", True):
        return []
    return [
        RQScheduleConfig(func=job.func, interval=job.interval, queue="default", description=job.description)
        for job in needed_jobs(config)
    ]
