"""One lead on the wire (version 1 of the receiver)."""

from __future__ import annotations

import re
from typing import Annotated, Literal, Optional

from pydantic import AwareDatetime, BaseModel, BeforeValidator, ConfigDict, Field, StringConstraints, field_validator, model_validator

from .visit import Visit


def Text(size: int):  # noqa: N802 - reads as a type
    """What a visitor typed, cut to what the receiver takes. A long text must not fail the form: the lead is worth more than its tail."""
    return Annotated[str, BeforeValidator(lambda value: _cut(value, size))]


def _cut(value, size: int):
    if not isinstance(value, str):
        return value
    value = value.replace("\x00", "").strip()
    return value if len(value) <= size else value[:size - 1] + "…"


Key = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9][A-Za-z0-9:._-]{2,199}$")]

#: Names inside `details` that every sender uses alike, and the fields of `Lead` they come from.
SHARED = {"page": "page", "campaign": "campaign", "consentVersion": "consent_version", "language": "language"}


class Lead(BaseModel):
    """What the receiver knows by name. A wrong name, key or time is a fault of the code and raises; a long text of a visitor is cut. Anything else a project wants to pass on goes into ``details`` as named texts."""

    model_config = ConfigDict(extra="forbid", frozen=True, str_strip_whitespace=True)

    key: Key = Field(description="Names the row in the sender's own system, for example `site-lead:17`. One key, one lead, for ever.")
    received_at: AwareDatetime = Field(serialization_alias="receivedAt", description="When the person sent the form.")
    source: Annotated[str, StringConstraints(min_length=1, max_length=64)] = Field(description="Key of a lead source that the receiver knows.")
    form: Text(160) = ""
    name: Text(255) = ""
    email: Text(320) = ""
    phone: Text(64) = ""
    company: Text(255) = ""
    message: Text(10_000) = ""
    ad_consent: Optional[bool] = Field(default=None, serialization_alias="adConsent", description="None: the person was not asked.")
    contact_channel: Literal["", "email", "phone", "telegram", "whatsapp"] = Field(default="", serialization_alias="contactChannel")
    contact_handle: Text(200) = Field(default="", serialization_alias="contactHandle")
    page: Text(2000) = Field(default="", description="Address of the page with the form. Its query and fragment are cut: they may hold personal data.")
    campaign: Text(2000) = ""
    consent_version: Text(2000) = Field(default="", description="Which wording the person agreed to.")
    language: Text(2000) = ""
    details: dict[str, str] = Field(default_factory=dict, description="Named texts of the project's own.")
    visit: Optional[Visit] = Field(default=None, description="What the site knows about the visitor, from `visit_of`. Sent only to a receiver with `visit=True`.")

    @field_validator("page")
    @classmethod
    def _page(cls, value: str) -> str:
        return re.split(r"[?#]", value, maxsplit=1)[0]

    @field_validator("details")
    @classmethod
    def _details(cls, value: dict[str, str]) -> dict[str, str]:
        wrong = [name for name in value if not re.fullmatch(r"[a-z][a-zA-Z0-9]{0,31}", name)]
        if wrong:
            raise ValueError(f"a detail is named like `pageUrl`, not so: {', '.join(wrong)}")
        if taken := SHARED.keys() & value.keys():
            raise ValueError(f"these have a field of their own: {', '.join(sorted(taken))}")
        return {name: _cut(text, 2000) for name, text in value.items()}

    def all_details(self) -> dict[str, str]:
        """The project's own texts and the names agreed with the receiver. Version 1 gets no new named field, so they travel here."""
        found = self.details | {name: getattr(self, field) for name, field in SHARED.items()}
        return {name: text for name, text in found.items() if text}

    @model_validator(mode="after")
    def _not_too_many(self) -> "Lead":
        if len(self.all_details()) > 20:
            raise ValueError("at most 20 details, page, campaign, consent_version and language counted")
        return self
