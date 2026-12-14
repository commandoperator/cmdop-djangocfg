"""The scheduled refresh jobs django-cfg registers itself (``schedules.py``). Each raises on failure, so RQ records it."""


def refresh_llm_models() -> int:
    """Fetch the OpenRouter catalogue into the database; the number of models stored."""
    from django_cfg.modules.django_llm.registry.models import ModelsCache

    cache = ModelsCache()
    if not cache.refresh():
        raise RuntimeError("OpenRouter catalogue fetch failed; the stored copy stays in use")
    return len(cache.models)


def refresh_edge_ranges() -> int:
    """Fetch Cloudflare's ranges into the database; the number of ranges stored."""
    from django_cfg.core.edge import refresh_cloudflare_ranges

    return refresh_cloudflare_ranges()
