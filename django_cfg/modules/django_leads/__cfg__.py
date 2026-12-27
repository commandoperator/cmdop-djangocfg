"""``DjangoConfig.lead_receiver`` and ``lead_receivers``: where the leads of this project go."""

from __future__ import annotations

import ipaddress
import re
from pathlib import Path
from typing import Optional
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator, model_validator


def _private(host: str) -> bool:
    """A name of the container network (no dot) or a private address: only there may the call go without TLS."""
    try:
        return ipaddress.ip_address(host).is_private
    except ValueError:
        return "." not in host or host.endswith(".internal")


class LeadReceiver(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, hide_input_in_errors=True)  # an error must not print the key

    url: str = Field(description="Where the receiver is mounted, for example https://crm.example.com, or https://example.com/crm when it is part of another "
        "project. The path is signed, so it is the one that the receiver sees. Plain http only inside a private network.")
    key_id: str = Field(default="", description="Name of the key, as the receiver knows it.")
    secret: Optional[SecretStr] = Field(default=None, description="The key: 64 hexadecimal characters.")
    sent_elsewhere: bool = Field(default=False, description="This process has no key on purpose: it keeps the leads, and a worker that has the key sends them.")
    timeout: float = Field(default=10.0, gt=0, le=60, description="Seconds for one call.")
    visit: bool = Field(default=False, description="Send what the site knows about the visitor (`Lead.visit`). Only for a receiver that takes it: an older one refuses the lead.")
    queue: str = Field(default="default", description="RQ queue of the deliveries.")
    alarm_after_minutes: int = Field(default=30, ge=1, description="A lead that waits longer than this raises an alarm.")
    keep_days: int = Field(default=90, ge=1, description="How long the row of a settled lead stays. It holds no word of the person.")

    def get_rq_schedules(self):
        from django_cfg.models.django.django_rq import RQScheduleConfig

        return [RQScheduleConfig(func="django_cfg.modules.django_leads.tasks.sweep", interval=60, timeout=300, queue=self.queue,
                                 description="Send the leads that wait, alarm about those that wait too long")]

    @field_validator("url")
    @classmethod
    def _origin(cls, value: str) -> str:
        parts = urlsplit(value.strip())
        host = parts.hostname or ""
        if parts.scheme not in ("https", "http") or not host or parts.username or parts.query or parts.fragment:
            raise ValueError("url is an address such as https://crm.example.com or https://example.com/crm")
        if parts.scheme == "http" and not _private(host):
            raise ValueError("a lead holds a person's address: http is allowed only inside a private network, use https")
        return f"{parts.scheme}://{parts.netloc}{parts.path.rstrip('/')}"

    @classmethod
    def from_key_file(cls, path, **options) -> "LeadReceiver":
        """``<key id> <secret>`` on the first line, the file that the receiver's operator hands over."""
        words = Path(path).read_text().split("\n", 1)[0].split()
        if len(words) != 2:
            raise ValueError(f"{path} holds no line `<key id> <secret>`")
        return cls(key_id=words[0], secret=words[1], **options)

    @property
    def prefix(self) -> str:
        return urlsplit(self.url).path

    @field_validator("key_id")
    @classmethod
    def _key_id(cls, value: str) -> str:
        if value and not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,31}", value):
            raise ValueError("key_id is up to 32 small letters, digits and hyphens")
        return value

    @field_validator("secret")
    @classmethod
    def _secret(cls, value: Optional[SecretStr]) -> Optional[SecretStr]:
        if value is not None and not re.fullmatch(r"[0-9a-f]{64}", value.get_secret_value()):
            raise ValueError("secret is 64 hexadecimal characters")  # never the value itself
        return value

    @model_validator(mode="after")
    def _a_key_or_said_so(self) -> "LeadReceiver":
        # A forgotten key must stop the start; a process that shall not have one says it.
        if self.sent_elsewhere and self.secret is not None:
            raise ValueError("sent_elsewhere is for a process without the key: leave out either of them")
        if not self.sent_elsewhere and (self.secret is None or not self.key_id):
            raise ValueError("key_id and secret are missing; a process that only keeps the leads for a worker says sent_elsewhere=True")
        return self


def receivers_of(config) -> dict[str, LeadReceiver]:
    """Every receiver by its name. ``lead_receiver`` is the one without a name."""
    one = getattr(config, "lead_receiver", None)
    return ({"": one} if one is not None else {}) | dict(getattr(config, "lead_receivers", None) or {})
