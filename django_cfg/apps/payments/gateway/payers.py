"""Finding a payer by its name."""

from __future__ import annotations

from django.utils.module_loading import import_string

from ..config import get_payments_config
from ..contract import Payer, PayerNotConfigured


class UnknownPayer(PayerNotConfigured):
    """No payer of this name in `PaymentsConfig.provider_registry`."""


def get_payer(name: str | None = None) -> Payer:
    config = get_payments_config()
    name = name or config.default_provider
    path = config.provider_registry.get(name)
    if not path:
        raise UnknownPayer(f"no payer named {name!r} in PaymentsConfig.provider_registry")
    return import_string(path)()


def counts_here(environment: str, owner, handler) -> bool:
    """Whether what was paid in this environment gives anything on this installation."""
    if environment == get_payments_config().grant_environment:
        return True
    return environment == "sandbox" and owner is not None and handler.allows_sandbox(owner)
