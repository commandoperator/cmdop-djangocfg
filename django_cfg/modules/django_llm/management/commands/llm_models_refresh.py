"""Refresh the OpenRouter model catalogue (prices): run it from the scheduler, not from a request.

    python manage.py llm_models_refresh

The catalogue prices every LLM call that the provider does not price itself. It is stored in the database
(``django_cfg_refreshed_data``, key ``llm.openrouter_models``), so every process (API, worker, scheduler) reads the
same copy and follows a refresh within minutes, without a shared volume. With django_rq on, django-cfg schedules
this command itself (every 6 h). Exit status 1 when the fetch failed (the previous copy stays in use and the error is
recorded on the row).
"""

from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "Fetch the OpenRouter model catalogue now and store it in the database"

    def handle(self, *args, **options):
        from django_cfg.modules.django_llm.registry.models import ModelsCache

        cache = ModelsCache()
        if not cache.api_key:
            self.stderr.write("No OpenRouter API key configured: nothing to fetch.")
            raise SystemExit(1)
        if cache.refresh():
            self.stdout.write(f"OpenRouter catalogue: {len(cache.models)} models stored")
            return
        age = "none" if cache.last_fetch_time is None else cache.last_fetch_time.isoformat(timespec="seconds")
        self.stderr.write(f"OpenRouter catalogue fetch failed; still using the copy from {age} ({len(cache.models)} models)")
        raise SystemExit(1)
