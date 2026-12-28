"""``DjangoConfig.form_checks``: the forms of this project whose way to a person is checked."""

from __future__ import annotations

import re
from typing import Optional
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

_NAME = r"[a-z][a-z0-9_-]{0,39}"


class FormCheck(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    name: str = Field(description="Short name of the form, for example contact.")
    url: str = Field(description="The public address that the form posts to, as a visitor's browser sees it.")
    lead: str = Field(description="Dotted path of a function that gets the run and returns the JSON body as the form would send it.")
    origin: Optional[str] = Field(default=None, description="The site's origin, for example https://example.com. When it is another host than `url`, the browser's preflight is checked first.")
    page: Optional[str] = Field(default=None, description="The page with the form. Set it when a browser fills the form in from outside (form_check_browser); its result is then expected as often.")
    ways: list[str] = Field(default_factory=list, description="What must happen to a lead, for example row, crm, mail, telegram. The project's code proves each.")
    not_proven: dict[str, str] = Field(default_factory=dict, description="A way that cannot be proven yet, and why. The result is then never green.")
    clean: Optional[str] = Field(default=None, description="Dotted path of a function that gets the ids of runs older than a day and removes their rows.")
    enabled: bool = Field(default=True, description="False: the schedule sends nothing, and the form counts as off, not as broken. App and tables stay, so the switch needs no migration.")
    every_hours: int = Field(default=24, ge=1, le=168, description="How often the check runs by itself.")
    wait_minutes: int = Field(default=15, ge=1, le=240, description="A way without a proof after this long has failed.")
    timeout: float = Field(default=20.0, gt=0, le=60, description="Seconds for one call.")

    @field_validator("name")
    @classmethod
    def _name(cls, value: str) -> str:
        if not re.fullmatch(_NAME, value):
            raise ValueError("a name is up to 40 small letters, digits, '-' and '_'")
        return value

    @field_validator("url", "origin", "page")
    @classmethod
    def _address(cls, value: Optional[str]) -> Optional[str]:
        parts = urlsplit(value or "https://unset")
        if parts.scheme not in ("https", "http") or not parts.hostname or parts.username or parts.fragment:
            raise ValueError("an address such as https://example.com/api/contact/")
        return value

    @field_validator("lead", "clean")
    @classmethod
    def _dotted(cls, value: Optional[str]) -> Optional[str]:
        if value is not None and not re.fullmatch(r"\w+(\.\w+)+", value):
            raise ValueError("a dotted path such as apps.leads.form_check.lead")
        return value

    @model_validator(mode="after")
    def _ways(self) -> "FormCheck":
        named = [*self.ways, *self.not_proven]
        if not named:
            raise ValueError("name at least one way: a check that looks at nothing would always be green")
        if len(set(named)) != len(named) or not all(re.fullmatch(_NAME, way) for way in named):
            raise ValueError("each way has a short name of its own, in `ways` or in `not_proven`")
        if self.origin and urlsplit(self.origin).path not in ("", "/"):
            raise ValueError("origin is only scheme and host")
        return self

    @staticmethod
    def get_rq_schedules():
        """One look every five minutes for all forms: starts what is due, ends what waited too long, removes old rows."""
        from django_cfg.models.django.django_rq import RQScheduleConfig

        return [RQScheduleConfig(func="django_cfg.modules.django_form_check.tasks.tick", interval=300, timeout=600, queue="default",
                                 description="Check that the site's forms still bring a lead to a person")]
