"""
Django CFG Health Check Views

Built-in health monitoring endpoints that auto-configure from DjangoConfig.
"""

from typing import Any, Dict

from django.conf import settings
from django.db import transaction
from django.http import JsonResponse
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views import View

from django_cfg.core.integration import get_current_version

from .checks import readiness


def _base_health_payload() -> Dict[str, Any]:
    """Return fields shared by all health surfaces."""
    try:
        config = getattr(settings, 'config', None)
        service = config.project_name if config else "unknown"
    except Exception:
        service = "unknown"

    return {
        "status": "ok",
        "ok": True,
        "timestamp": timezone.now().isoformat(),
        "service": service,
        "version": get_current_version(),
    }


# ATOMIC_REQUESTS, on by default, opens a transaction before the view: without this an address that never asks the database fails with it.
@method_decorator(transaction.non_atomic_requests, name="dispatch")
class LiveHealthView(View):
    """Dependency-free process liveness for load balancers and CLI probes."""

    def get(self, request):
        """Return minimal process health status."""
        return JsonResponse(_base_health_payload())


@method_decorator(transaction.non_atomic_requests, name="dispatch")
class HealthCheckView(View):
    """Readiness: may this process be given people? The databases, the cache and the machine; what counts is told in `readiness()`."""

    def get(self, request):
        """The state of what a page needs; 503 when the default database does not answer."""
        payload, code = readiness()
        return JsonResponse({**_base_health_payload(), **payload, "ok": code == 200}, status=code)
