"""System checks for refreshed data and the shared cache.

django_cfg.I061  The refreshes django-cfg schedules for this project ("llm_models_refresh every 6 h, ...").
django_cfg.W061  A refresh is needed but nothing runs it: django_rq is off, or its schedules are turned off.
django_cfg.W063  Production or staging without Redis: the default cache falls back to a per-container file cache, so
                 rate limits and throttles are no longer shared. Warning in this release, an error in the next one;
                 ``cache_default=CacheConfig(backend_override=...)`` keeps a chosen backend explicitly.
django_cfg.W065  Production or staging where nobody is told when a scheduled job stops succeeding: no admin email with a
                 sending backend and no Telegram.
django_cfg.W066  Requests from the chat for a person (``ChatConfig.handoff``) are stored and nobody is told.
django_cfg.E087  ``ChatConfig.handoff.to_receiver`` names a lead receiver that is not configured.
django_cfg.W088  ``to_receiver`` and ``on_handoff`` together: two leads for one request when the hook sends it too.
"""

from __future__ import annotations

from django.core.checks import Error, Info, Warning, register


def _config():
    from django_cfg.core.state import get_current_config

    return get_current_config()


@register()
def check_refreshed_schedules(app_configs, **kwargs):
    config = _config()
    if config is None:
        return []
    from django_cfg.apps.system.refreshed.schedules import needed_jobs

    jobs = needed_jobs(config)
    if not jobs:
        return []
    labels = ", ".join(job.label() for job in jobs)
    rq = getattr(config, "django_rq", None)
    if rq is not None and rq.enabled and getattr(rq, "refreshed_data_schedules", True):
        return [Info(f"django-cfg schedules: {labels}.", id="django_cfg.I061")]
    why = "django_rq is off" if rq is None or not rq.enabled else "django_rq.refreshed_data_schedules is False"
    commands = " and ".join(f"`manage.py {job.name}`" for job in jobs)
    return [Warning(
        f"Nothing refreshes django-cfg's reference data ({why}): {labels} would be needed.",
        hint=(f"Turn django_rq on, or run {commands} from your own scheduler. Until then the stored copy (or the "
              "bundled one) ages: LLM prices drift, and a new Cloudflare range is treated as an unknown proxy."),
        id="django_cfg.W061",
    )]


@register()
def check_schedule_alert_route(app_configs, **kwargs):
    config = _config()
    rq = getattr(config, "django_rq", None)
    if rq is None or not rq.enabled or not rq.health.schedule_success_check:
        return []
    if getattr(config, "env_mode", None) not in ("production", "staging"):
        return []
    from django_cfg.modules.django_rq.health.schedule_success import alert_routes

    if alert_routes():
        return []
    return [Warning(
        "No alert route: a scheduled job that stops succeeding will only be written to the log.",
        hint="Set admin_emails and an email backend, or telegram.",
        id="django_cfg.W065",
    )]


@register()
def check_chat_requests_are_heard(app_configs, **kwargs):
    handoff = getattr(getattr(_config(), "chat", None), "handoff", None)
    if handoff is None or handoff.on_handoff or handoff.telegram or handoff.to_receiver is not None:
        return []
    if handoff.email:
        from django_cfg.modules.django_email import get_admin_emails

        if handoff.email_to or get_admin_emails():
            return []
    return [Warning(
        "Chat requests for a person reach nobody: they are only stored in the admin.",
        hint="Set email=True (with email_to or admin_emails), telegram=True or on_handoff in ChatConfig.handoff.",
        id="django_cfg.W066",
    )]


@register()
def check_chat_requests_reach_the_crm(app_configs, **kwargs):
    config = _config()
    handoff = getattr(getattr(config, "chat", None), "handoff", None)
    if handoff is None or handoff.to_receiver is None:
        return []
    from django_cfg.modules.django_leads import client

    found, known = [], client.receivers_of(config)
    if handoff.to_receiver not in known:
        found.append(Error(
            f"ChatConfig.handoff.to_receiver names a lead receiver that is not configured: {handoff.to_receiver!r}.",
            hint='Set DjangoConfig.lead_receiver for "", or name one of lead_receivers. Until then the requests wait in the admin.',
            id="django_cfg.E087",
        ))
    if handoff.on_handoff:
        found.append(Warning(
            "ChatConfig.handoff has both to_receiver and on_handoff: if the hook sends the request to the CRM too, each becomes two leads.",
            hint="Drop one of them. When the hook does something else, silence this check.",
            id="django_cfg.W088",
        ))
    return found


@register()
def check_production_cache(app_configs, **kwargs):
    config = _config()
    if config is None or getattr(config, "env_mode", None) not in ("production", "staging"):
        return []
    if getattr(config, "redis_url", None):
        return []
    cache = getattr(config, "cache_default", None)
    if cache is not None and (getattr(cache, "backend_override", None) or getattr(cache, "redis_url", None)):
        return []
    return [Warning(
        "No Redis in production: the default cache is a file cache inside each container.",
        hint=("Rate limits, throttles and anything else kept in the cache are no longer shared between processes. "
              "Set redis_url, or keep a backend on purpose with cache_default=CacheConfig(backend_override=...). "
              "This becomes an error in the next django-cfg release."),
        id="django_cfg.W063",
    )]
