"""Refresh the OpenRouter model catalogue (prices) on disk: run it from the scheduler, not from a request.

    python manage.py llm_models_refresh

The catalogue prices every LLM call that the provider does not price itself. A request never waits for it: a stale
copy on disk is used and refreshed in the background. A scheduled refresh keeps that copy young, so no request
starts a fetch at all. Exit status 1 when the fetch failed (the previous copy stays in use).
"""

from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "Fetch the OpenRouter model catalogue now and save it to the on-disk cache"

    def handle(self, *args, **options):
        from django_cfg.modules.django_llm.registry.models import ModelsCache

        cache = ModelsCache()
        if not cache.api_key:
            self.stderr.write("No OpenRouter API key configured: nothing to fetch.")
            raise SystemExit(1)
        if cache.refresh():
            self.stdout.write(f"OpenRouter catalogue: {len(cache.models)} models saved to {cache.cache_file}")
            return
        age = "none" if cache.last_fetch_time is None else cache.last_fetch_time.isoformat(timespec="seconds")
        self.stderr.write(f"OpenRouter catalogue fetch failed; still using the copy from {age} ({len(cache.models)} models)")
        raise SystemExit(1)
