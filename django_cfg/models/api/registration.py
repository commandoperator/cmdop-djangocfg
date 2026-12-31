"""Who may create an account by signing in."""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator


class RegistrationConfig(BaseModel):
    """Open or closed registration, for every way to sign in (email code, Google, GitHub, One Tap).

    Example:
        ```python
        from django_cfg import DjangoConfig, RegistrationConfig

        class MyConfig(DjangoConfig):
            registration: RegistrationConfig = RegistrationConfig(mode="closed", invited=["ann@acme.com", "@acme.com"])
        ```
    """

    model_config = ConfigDict(frozen=True, extra="forbid")

    mode: Literal["open", "closed"] = Field(
        default="open",
        description="'closed': only existing accounts and invited addresses can sign in. Anybody else gets the same answer to a code request, and no email",
    )
    invited: tuple[str, ...] = Field(
        default=(), description="Closed mode: addresses that may create an account, or a whole domain as '@acme.com'",
    )
    is_invited: Optional[str] = Field(
        default=None, min_length=3, max_length=300,
        description="Closed mode: dotted path of `fn(email: str, site_key: str | None) -> bool`, asked besides `invited`. An error counts as no",
    )
    new_address_codes_per_ip_day: Optional[int] = Field(
        default=20, ge=1,
        description="The same limit per visitor IP (an IPv6 /64 counts as one), counted first; None = no limit. Only public addresses count, so it needs `edge` set up behind a proxy",
    )
    new_address_codes_per_day: Optional[int] = Field(
        default=500, ge=1,
        description="Code emails per site and UTC day to addresses without an account; None = no limit. Shared fairly between networks. Above it the answer stays the same and nothing is sent",
    )

    app_of: Optional[str] = Field(
        default=None, min_length=3, max_length=300,
        description="Dotted path of `fn(request) -> str | None`: which of your apps the sign-in comes from, for the totals in the admin. Say a word only when you can believe it, not a raw header",
    )
    apps: tuple[str, ...] = Field(default=(), description="The words that `app_of` may say, such as ('ios', 'android'). Any other counts as 'other'")
    silent_after_days: Optional[int] = Field(
        default=None, ge=1, le=90,
        description="Tell the admins (e-mail, Telegram, log) when in so many whole days nobody got in, though people tried on two of them at least, or codes went to new addresses and no account was made. None = say nothing. Needs the daily jobs of `django_rq`",
    )

    @field_validator("apps")
    @classmethod
    def _apps(cls, value: tuple[str, ...]) -> tuple[str, ...]:
        if any(not item or len(item) > 32 for item in value):
            raise ValueError("registration.apps takes words of 1 to 32 characters.")
        return value

    @field_validator("invited")
    @classmethod
    def _addresses(cls, value: tuple[str, ...]) -> tuple[str, ...]:
        out = tuple(item.strip().lower() for item in value)
        if any(item.count("@") != 1 or item.endswith("@") for item in out):
            raise ValueError("registration.invited takes addresses ('ann@acme.com') and domains ('@acme.com').")
        return out


__all__ = ["RegistrationConfig"]
