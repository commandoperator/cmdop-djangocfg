"""System checks for signing in.

django_cfg.W073  A fixed code of `test_accounts` has another length than OTP_CODE_LENGTH: the form has no room for it.
django_cfg.W074  Development mode on an address that is open to everybody: sign-in is made easy there on purpose.
"""

from __future__ import annotations

import ipaddress
from urllib.parse import urlsplit

from django.core.checks import Tags, Warning, register


def _is_public(url: str) -> bool:
    host = (urlsplit(url or "").hostname or "").lower()
    if "." not in host or host.endswith((".localhost", ".local", ".test", ".internal", ".home.arpa")):
        return False
    try:
        return ipaddress.ip_address(host).is_global
    except ValueError:
        return True


@register(Tags.security)
def check_sign_in(app_configs, **kwargs):
    from django.conf import settings

    from django_cfg.core.state import get_current_config

    config = get_current_config()
    if config is None:
        return []
    problems = []
    length = 6 if getattr(settings, "OTP_CODE_LENGTH", 4) == 6 else 4
    if config.test_accounts.lengths - {length}:
        problems.append(Warning(
            f"A code in test_accounts.codes has another length than the codes of this project ({length} digits).",
            hint=f"Give every account in TEST_ACCOUNTS__CODES a code of {length} digits, or set OTP_CODE_LENGTH.",
            id="django_cfg.W073",
        ))
    if not config.is_production and (_is_public(config.api_url) or _is_public(config.site_url)):
        problems.append(Warning(
            f"env_mode is '{config.env_mode.value}' on a public address: such a mode is loose on purpose. In development existing "
            "accounts sign in without the code from their mail.",
            hint="Set DJANGO_ENV=production (or env_mode) on every host that others can reach.",
            id="django_cfg.W074",
        ))
    return problems
