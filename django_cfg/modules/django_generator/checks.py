"""System checks of the OpenAPI groups.

django_cfg.W091  Two apps of the groups have one last name (`apps.shop`, `partner.shop`), so both are mounted at `/<api_prefix>/shop/`:
                 where their paths meet only the first one answers, and their operations get one tag.
"""

from __future__ import annotations

import fnmatch
from collections import defaultdict

from django.conf import settings
from django.core.checks import Tags, Warning, register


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


def _has_urls(app: str) -> bool:
    from django_cfg.modules.django_generator.openapi.groups.discovery import discover_app_url_modules

    return bool(discover_app_url_modules(app))


def shared_addresses(config) -> list:
    found = defaultdict(set)
    for group in config.groups:
        for app in group.apps:
            if "*" not in app and not app.startswith(("django_cfg.", "extensions.")) and _has_urls(app):
                found[app.rsplit(".", 1)[-1]].add(app)
    prefix = config.api_prefix.strip("/")
    return [
        Warning(
            f"{', '.join(sorted(apps))} are mounted at one address, /{prefix}/{name}/.",
            hint="Give one of them another folder name, or take it out of the groups and mount it in your own urls.py.",
            id="django_cfg.W091",
        )
        for name, apps in sorted(found.items())
        if len(apps) > 1
    ]


@register(Tags.urls)
def check_group_addresses(app_configs, **kwargs):
    from django_cfg.core.state.registry import get_current_config

    config = getattr(get_current_config(), "openapi_client", None)
    return shared_addresses(config) if config is not None and config.enabled else []
