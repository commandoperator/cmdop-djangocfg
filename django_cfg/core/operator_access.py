"""Private route inventory and its common host policy."""

from functools import wraps

from django.http import HttpResponseNotFound
from django.urls import get_script_prefix
from django.http.request import split_domain_port
from asgiref.sync import iscoroutinefunction

from .admin_access import CFG_ADMIN_PREFIX
from .state.registry import get_current_config

OPERATOR_PATHS = (
    CFG_ADMIN_PREFIX, "/django-rq/", "/metrics/", "/healthz/ready/",
    "/cfg/realtime/admin/", "/cfg/openapi/",
)


def is_operator_path(request_path: str) -> bool:
    prefix = get_script_prefix().rstrip("/")
    return (request_path.rstrip("/") + "/").startswith(
        tuple(prefix + path for path in OPERATOR_PATHS)
    )


def operator_hosts(config) -> tuple[str, ...]:
    return tuple(getattr(getattr(config, "operator_access", None), "hosts", ()))


def use_host_guard(config) -> bool:
    return config is not None and getattr(config, "is_production", not getattr(config, "debug", False))


def allows_host(request, hosts) -> bool:
    if not hosts:
        return True
    # Only the ingress Host participates. Forwarded-Host can be caller supplied.
    host, _ = split_domain_port(request.META.get("HTTP_HOST", "").lower())
    return any(
        host.endswith(pattern[1:]) if pattern.startswith("*.") else host == pattern
        for pattern in hosts
    )


def operator_not_found():
    return HttpResponseNotFound("Not found", content_type="text/plain", headers={"Cache-Control": "private, no-store"})


def operator_only(view):
    """Apply the same shared host policy to a project-owned operator view."""
    def allowed(request):
        config = get_current_config()
        return not use_host_guard(config) or allows_host(request, operator_hosts(config))

    if iscoroutinefunction(view):
        @wraps(view)
        async def guarded(request, *args, **kwargs):
            if not allowed(request):
                return operator_not_found()
            return await view(request, *args, **kwargs)
    else:
        @wraps(view)
        def guarded(request, *args, **kwargs):
            if not allowed(request):
                return operator_not_found()
            return view(request, *args, **kwargs)
    return guarded
