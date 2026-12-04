"""AI agent policy: one setting that tells AI agents a site is off-limits.

Use the opt-in ``protect-commercial`` preset to reserve training and allow public-page search and personal assistants.

An instruction layer, not a block. With ``mode="deny"`` the framework says, in
every place an agent or crawler is known to look, that automated access by AI
agents is not permitted:

- ``/robots.txt``: a group disallowing the AI crawler and user-fetcher tokens,
  plus ``Content-Signal`` and ``Content-Usage`` lines in the ``*`` group (never
  ``Disallow: /`` for ``*``: search engines and people stay welcome);
- response headers: ``Content-Usage``, ``X-Robots-Tag: noai, noimageai`` merged
  with an existing value, ``tdm-reservation: 1`` and a ``Link`` to the policy;
- ``/.well-known/tdmrep.json`` (W3C TDMRep);
- optionally (``refuse_identified=True``) a 403 with the same plain sentence for
  agents that identify themselves.

``mode="allow"`` (the default) emits nothing and adds no middleware.

Env (the same ``__`` nested style as ``DATABASE__URL``): ``AI_AGENTS__MODE``,
``AI_AGENTS__POLICY_URL``, ``AI_AGENTS__NOTICE``, ``AI_AGENTS__REFUSE_IDENTIFIED``,
``AI_AGENTS__TRUST_UNVERIFIED_SIGNATURE_AGENT``, ``AI_AGENTS__REFUSE_EXEMPT_PATHS``.
A value passed in code wins over env.
"""

from __future__ import annotations

from typing import Annotated, Any, List, Literal, Optional

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

# The one sentence people and agents read: the footer notice, the 403 body, the
# policy JSON. The frontend default (@djangocfg/layouts, ai-agents/copy) is the
# same text; a test keeps them equal.
DEFAULT_NOTICE = (
    "Automated access, including AI agents and AI browsers acting for a user, "
    "is not permitted on this site."
)


COMMERCIAL_NOTICE = (
    "AI search and assistants helping a person may access public pages. "
    "AI training and bulk commercial copying are prohibited."
)


class AIAgentPolicy(BaseSettings):
    """Whether AI agents may use this site, and how the answer is published."""

    model_config = SettingsConfigDict(
        env_prefix="AI_AGENTS__",
        case_sensitive=False,
        validate_assignment=True,
        extra="forbid",
    )

    mode: Literal["allow", "deny", "protect-commercial"] = Field(
        default="allow",
        description="allow: emit nothing. deny: restrict all AI agents. protect-commercial: reserve training and allow search and personal assistants.",
    )
    policy_url: Optional[str] = Field(
        default=None,
        description=(
            "The human-readable policy page, absolute or a path on the frontend site "
            "(e.g. '/ai-policy'; resolved against the request's site_url)."
        ),
    )
    notice: Optional[str] = Field(
        default=None,
        description="Override of the one-sentence notice. Same text for people and agents.",
    )
    refuse_identified: bool = Field(
        default=False,
        description=(
            "deny mode only: answer 403 with the notice to agents that identify themselves "
            "(User-Agent Claude-Agent / Google-Agent; see trust_unverified_signature_agent)."
        ),
    )
    trust_unverified_signature_agent: bool = Field(
        default=False,
        description=(
            "Refuse on an OpenAI Web Bot Auth 'Signature-Agent: \"https://chatgpt.com\"' header "
            "without verifying its HTTP message signature. Off: signature verification is not "
            "implemented yet, and an unverified header proves nothing."
        ),
    )
    refuse_exempt_paths: Annotated[List[str], NoDecode] = Field(
        default_factory=list,
        description=(
            "Extra path prefixes never refused (the project's own tools). Health checks, "
            "robots.txt, /.well-known/ and the policy endpoint are always exempt."
        ),
    )

    @field_validator("mode", mode="before")
    @classmethod
    def _mode_alias(cls, value: Any) -> Any:
        if value == "allow-all":
            return "allow"
        if value == "deny-all":
            return "deny"
        return value

    @field_validator("refuse_exempt_paths", mode="before")
    @classmethod
    def _split_paths(cls, value: Any) -> Any:
        if isinstance(value, str):
            value = value.strip()
            if value.startswith("["):
                import json

                return json.loads(value)
            return [p.strip() for p in value.split(",") if p.strip()]
        return value

    @field_validator("refuse_exempt_paths")
    @classmethod
    def _absolute_paths(cls, value: List[str]) -> List[str]:
        for prefix in value:
            if not prefix.startswith("/"):
                raise ValueError(f"{prefix!r}: an exempt path starts with '/'")
        return value

    @field_validator("policy_url")
    @classmethod
    def _policy_url(cls, value: Optional[str]) -> Optional[str]:
        if value is None or not value.strip():
            return None
        value = value.strip()
        if not (value.startswith("/") or value.startswith("https://") or value.startswith("http://")):
            raise ValueError(f"{value!r}: policy_url is a path ('/ai-policy') or an absolute http(s) URL")
        return value

    @property
    def denies(self) -> bool:
        """True when the site publishes AI restrictions."""
        return self.mode != "allow"

    def notice_text(self) -> str:
        default = COMMERCIAL_NOTICE if self.mode == "protect-commercial" else DEFAULT_NOTICE
        return (self.notice or default).strip()


__all__ = ["AIAgentPolicy", "DEFAULT_NOTICE"]
