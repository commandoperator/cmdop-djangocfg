"""OpenAPI: API keys and the generated-client groups.

Split out of ``api/settings/config.py``.
"""

from __future__ import annotations

from typing import Optional

from django_cfg import ApiKeys, EgressConfig, LLMGovernanceConfig, OpenAPIClientConfig, OpenAPIGroupConfig

from api.environment import env


def build_api_keys() -> ApiKeys:
    return ApiKeys(
        openai=env.api_keys.openai,
        openrouter=env.api_keys.openrouter,
    )


def build_egress() -> Optional[EgressConfig]:
    """``EGRESS__PROXY_URL`` set: every framework call to the internet goes through it (Stage 2+ allow-list)."""
    if not env.egress.proxy_url:
        return None
    return EgressConfig(proxy_url=env.egress.proxy_url, direct_hosts=env.egress.direct_hosts)


def build_llm() -> Optional[LLMGovernanceConfig]:
    """LLM governance: always on, so every call's cost is counted (``manage.py llm_purposes``).

    ``LLM__PAUSED_PURPOSES`` (JSON list) switches purposes off; ``LLM__DAILY_BUDGET_USD`` (JSON object) caps their
    spend per UTC day.
    """
    return LLMGovernanceConfig(paused_purposes=env.llm.paused_purposes, daily_budget_usd=env.llm.daily_budget_usd)


def build_openapi_client_config() -> OpenAPIClientConfig:
    """Which apps land in which generated client package."""
    return OpenAPIClientConfig(
        enabled=True,
        generate_package_files=False,
        api_prefix="apix",
        output_dir="openapi",
        drf_title=f"{env.app.name} API",
        drf_description="Complete API documentation for Django CFG Demo Project",
        drf_version="1.0.0",
        groups=[
            # Not an installed app, so it has no group of its own accord.
            OpenAPIGroupConfig(name="cfg_visitor", apps=["django_cfg.apps.api.visitor"], title="Visitor API", description="Where the visitor of a page is", version="1.0.0"),
            OpenAPIGroupConfig(
                name="profiles",
                apps=["apps.profiles"],
                title="Profiles API",
                description="User profiles management",
                version="1.0.0",
                auth_required=True,
            ),
            OpenAPIGroupConfig(name="crypto", apps=["apps.crypto"], title="Crypto API", description="Crypto coin listings", version="1.0.0"),
            OpenAPIGroupConfig(name="contact", apps=["apps.contact"], title="Contact API", description="The contact form", version="1.0.0"),
            # Explicit tags: the group also claims the app's realtime topics (x-realtime, tagged by app name).
            OpenAPIGroupConfig(name="realtime_demo", apps=["apps.realtime_demo"], tags=["realtime_demo"], title="Realtime demo API", description="Demo pings for django_realtime", version="1.0.0"),
        ],
    )
