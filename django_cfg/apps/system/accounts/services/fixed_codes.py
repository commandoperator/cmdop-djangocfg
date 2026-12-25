"""Accounts that sign in with a fixed code from the configuration (`DjangoConfig.test_accounts`).

Several people know such a code, so whoever is signed in must not be able to keep the others out: no authenticator of their
own, no sign-in provider, no new address. Nor may they take away an API key, which would outlive the code.
"""

from __future__ import annotations

import hmac

from django_cfg.core.state import get_current_config


def fixed_code(user) -> str | None:
    """The code set for this account, or None: then it signs in like every other account."""
    if not (user and user.is_test_account and user.is_active and user.deleted_at is None):
        return None
    if user.is_staff or user.is_superuser:
        return None
    settings = getattr(get_current_config(), "test_accounts", None)
    return settings.code_for(user.email) if settings else None


def is_right(user, typed: str) -> bool:
    code = fixed_code(user)
    return code is not None and hmac.compare_digest(typed.encode(), code.encode())


__all__ = ["fixed_code", "is_right"]
