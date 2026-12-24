"""The host's `PaymentsConfig`, its handler and its mark. The one place where they are looked up."""

from __future__ import annotations

import re
from typing import TYPE_CHECKING

from django.core.exceptions import ImproperlyConfigured
from django.utils.module_loading import import_string

from django_cfg.core.state import get_current_config

if TYPE_CHECKING:
    from django_cfg.models.django.payments import PaymentsConfig

    from .handler import PaymentsHandler


def get_payments_config() -> PaymentsConfig:
    current = get_current_config()
    payments = getattr(current, "payments", None) if current else None
    if payments is None:
        raise ImproperlyConfigured("Payments are not configured: set `payments = PaymentsConfig(...)` on your DjangoConfig.")
    return payments


def get_handler() -> PaymentsHandler:
    from .handler import PaymentsHandler

    path = get_payments_config().handler
    return import_string(path)() if path else PaymentsHandler()


def get_installation() -> str:
    """Our mark on objects at the payer. Without a good one a payment would not be recognised as ours: so it raises."""
    config = get_payments_config()
    if config.installation:
        return config.installation
    project = getattr(get_current_config(), "project_name", "") or ""
    if not project.isascii() or not re.search(r"[A-Za-z0-9]", project):
        raise ImproperlyConfigured(f"payments: no mark can be made of the project name {project!r}; set PaymentsConfig(installation=...)")
    name = re.sub(r"[^A-Za-z0-9_.-]+", "-", project).strip("-")
    return f"{name[:50]}-{config.grant_environment}"
