"""django_cfg.W081: the hourly budget of rows (`drf_anonymous_rows_per_hour`) is counted by each process for itself."""

from __future__ import annotations

from django.conf import settings
from django.core.checks import Warning, register

_ALONE = ("LocMemCache", "DummyCache")


@register("django_cfg")
def check_row_budget_is_shared(app_configs, **kwargs):
    said = getattr(settings, "OPENAPI_CLIENT", None) or {}
    backend = settings.CACHES.get("default", {}).get("BACKEND", "")
    if settings.DEBUG or not said.get("drf_anonymous_rows_per_hour") or not backend.endswith(_ALONE):
        return []
    return [Warning(
        f"drf_anonymous_rows_per_hour is set, and the cache is {backend.rsplit('.', 1)[-1]}: each process counts for itself, or not at all.",
        hint="Set redis_url, so that all processes share one count.", id="django_cfg.W081")]
