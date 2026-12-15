"""System check for the MapKit JS key file.

django_cfg.W064  ``apple_maps`` is configured but its ``.p8`` file is missing, unreadable or not a MapKit JS key: the
                 token endpoint answers 503 until the file is in place. A warning, not an error, so a project starts
                 before the owner has placed the key.
"""

from __future__ import annotations

from django.core.checks import Warning, register


@register()
def check_apple_maps_key(app_configs, **kwargs):
    from django_cfg.apps.api.maps.tokens import KeyUnavailable, get_apple_maps_config, load_private_key

    config = get_apple_maps_config()
    if config is None:
        return []
    from pathlib import Path

    from django.conf import settings

    base = getattr(settings, "BASE_DIR", None)
    if base is not None and Path(config.private_key_path).resolve().is_relative_to(Path(base).resolve()):
        return [Warning(
            f"Apple Maps: private_key_path {config.private_key_path} is inside the project tree.",
            hint="Keep the .p8 file outside the repository, e.g. a Docker secret at /run/secrets/mapkit_p8.",
            id="django_cfg.W064",
        )]
    try:
        load_private_key(config.private_key_path)
    except KeyUnavailable as exc:
        return [Warning(
            f"Apple Maps: the MapKit JS key cannot be used: {exc}.",
            hint=("GET /cfg/maps/apple/token/ answers 503 until it can. Place the .p8 file at private_key_path, "
                  "readable by the app user (mode 0400 or 0600), outside the repository."),
            id="django_cfg.W064",
        )]
    return []
