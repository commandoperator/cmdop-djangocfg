"""System checks of the OpenAPI groups."""

from __future__ import annotations

import fnmatch

from django.conf import settings
from django.core.checks import Warning, register


@register("django_cfg")
def check_public_groups_beside_private_ones(app_configs, **kwargs):
    """A group without `tags` shows every operation of its apps on its schema page. Public, beside a private group over the same
    app, it shows the private one's paths and field names. (The other way round nothing leaks: the page wants a sign-in.)"""
    from .openapi.service import get_openapi_service

    service = get_openapi_service()
    if not service.is_enabled():
        return []
    apps = {g.name: {a for p in g.apps for a in settings.INSTALLED_APPS if fnmatch.fnmatch(a, p)} for g in service.list_groups()}
    closed = [g for g in service.list_groups() if g.schema_is_private]
    found = []
    for group in service.list_groups():
        if group.schema_is_private or group.tags:
            continue
        for other in closed:
            if shared := sorted(apps[group.name] & apps[other.name]):
                found.append(Warning(
                    f"The public schema page of the OpenAPI group {group.name!r} also shows the operations of the private group "
                    f"{other.name!r}: both take {', '.join(shared)}, and {group.name!r} has no `tags`.",
                    hint=f"Give {group.name!r} the `tags` of its own operations, or close its page with `schema_auth_required=True`.",
                    id="django_cfg.W068",
                ))
    return found
