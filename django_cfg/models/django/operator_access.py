"""Host-only policies for private operator routes."""

import json
import re
from typing import Annotated

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

_LABEL = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
_HOST = re.compile(rf"(?:\*\.)?{_LABEL}(?:\.{_LABEL})*\Z")


class OperatorAccessConfig(BaseSettings):
    """Use exact hostnames or a wildcard for a private DNS suffix."""

    model_config = SettingsConfigDict(
        env_prefix="OPERATOR_ACCESS__", validate_assignment=True,
        validate_default=True, extra="forbid",
    )
    hosts: Annotated[list[str], NoDecode] = Field(
        default_factory=list,
        description="Exact private hostnames or *.private.example patterns. Empty preserves existing routing.",
    )

    @field_validator("hosts", mode="before")
    @classmethod
    def split_hosts(cls, value):
        if isinstance(value, str):
            if value.lstrip().startswith("["):
                return json.loads(value)
            return [part.strip() for part in value.split(",") if part.strip()]
        return value

    @field_validator("hosts")
    @classmethod
    def validate_hosts(cls, values: list[str]) -> list[str]:
        hosts = [value.lower().rstrip(".") for value in values]
        for host in hosts:
            if not _HOST.fullmatch(host) or (host.startswith("*.") and host.count(".") < 2):
                raise ValueError("Operator hosts must be exact hostnames or wildcard private DNS suffixes")
        return hosts
