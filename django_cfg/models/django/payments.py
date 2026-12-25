"""
Payments configuration.

One super application, `django_cfg.apps.payments`: one-time charges and subscriptions, with Stripe as the default payer.
The host connects by one class, `PaymentsConfig.handler` (see `django_cfg.apps.payments.handler.PaymentsHandler`).

The Stripe SDK is an optional extra: `pip install django-cfg[payments]`.
"""

from __future__ import annotations

import re
from typing import TYPE_CHECKING, Literal

from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

if TYPE_CHECKING:
    from django_cfg.models.django.django_rq import RQScheduleConfig


class StripeConfig(BaseSettings):
    """Stripe's keys. Every field comes from `STRIPE__<FIELD>` when it is not given."""

    model_config = SettingsConfigDict(env_prefix="STRIPE__", extra="ignore", hide_input_in_errors=True)

    secret_key: SecretStr = Field(default=SecretStr(""), description="sk_live_... / sk_test_... (or a restricted rk_... key); server only")
    publishable_key: str = Field(default="", description="pk_live_... / pk_test_...; safe in the browser")
    webhook_secret: SecretStr = Field(default=SecretStr(""), description="whsec_...; comma-separated while you rotate it")
    timeout: float = Field(default=10.0, gt=0, le=60, description="Seconds one call to Stripe may take")

    @property
    def webhook_secrets(self) -> list[str]:
        return [part.strip() for part in self.webhook_secret.get_secret_value().split(",") if part.strip()]

    def malformed(self) -> list[str]:
        """What cannot be a value of Stripe's, such as one pasted twice. Tells the place and the length, never the value."""
        found, seen = [], set()
        key = self.secret_key.get_secret_value()
        if key and (len(re.findall(r"(?:sk|rk)_(?:live|test)_", key)) != 1 or not re.fullmatch(r"(?:sk|rk)_\w+", key, re.ASCII)):
            found.append(f"secret_key is not exactly one key ({len(key)} characters)")
        for number, part in enumerate(self.webhook_secrets, start=1):
            if not re.fullmatch(r"whsec_[A-Za-z0-9+/=]+", part):
                found.append(f"webhook_secret, part {number} is not exactly one secret ({len(part)} characters)")
            elif part in seen:
                found.append(f"webhook_secret, part {number} repeats an earlier one")
            seen.add(part)
        return found


class PaymentsConfig(BaseModel):
    """
    Payments: one-time charges and subscriptions.

    Example:
        ```python
        payments = PaymentsConfig(
            handler="apps.billing.payments.Billing",
            success_url="https://my.example.com/billing/thanks",
            cancel_url="https://my.example.com/billing",
        )
        ```
    """

    model_config = ConfigDict(extra="forbid")

    enabled: bool = Field(default=True, description="Install the payments application")

    handler: str | None = Field(
        default=None,
        description="Dotted path of your PaymentsHandler subclass: what a code costs, and what a paid owner gets",
    )
    owner_model: str | None = Field(
        default=None,
        description='Who pays, as "app_label.Model" (default: the user model). Fixed after the first migrate',
    )
    default_provider: str = Field(default="stripe", description="The payer used when none is named")
    provider_registry: dict[str, str] = Field(
        default_factory=lambda: {"stripe": "django_cfg.apps.payments.providers.stripe.StripePayer"},
        description="Payer name -> dotted path of its class",
    )
    default_currency: str = Field(default="usd", description="ISO code used when an offer names no currency")

    success_url: str = Field(default="", description="Where the payer's page sends a person who has paid; that page only says thank you, the event does the work")
    cancel_url: str = Field(default="", description="Where the payer's page sends a person who has not paid")
    account_url: str = Field(default="", description="Where the payer's portal sends a person back to (default: cancel_url)")

    grant_environment: Literal["live", "sandbox"] = Field(
        default="live",
        description="Which payments count here. 'sandbox' on a dev or staging stand; test payments never grant on a live one",
    )
    installation: str = Field(
        default="",
        description="Marks what this installation makes at the payer, so that two of them on one account keep apart (default: the project name and grant_environment)",
    )

    stripe: StripeConfig = Field(default_factory=StripeConfig, description="Stripe's keys (STRIPE__* in the environment)")

    @field_validator("installation")
    @classmethod
    def _plain(cls, value: str) -> str:
        if value and not re.fullmatch(r"[A-Za-z0-9_.-]{1,64}", value):
            raise ValueError("payments.installation: Latin letters, digits, '.', '_' and '-', 64 at most")
        return value

    @field_validator("success_url", "cancel_url", "account_url")
    @classmethod
    def _absolute(cls, value: str) -> str:
        if value and not re.match(r"https?://[^/\s]+", value):
            raise ValueError("payments: return addresses are absolute (https://...)")
        return value

    def get_rq_schedules(self) -> list[RQScheduleConfig]:
        """The safety nets: events that failed, owners who are gone, and the daily comparison with the payer."""
        if not self.enabled:
            return []
        from django_cfg.models.django.django_rq import RQScheduleConfig

        return [
            RQScheduleConfig(
                func="django_cfg.apps.payments.tasks.sweep", interval=600, queue="default",
                description="Payments: failed events again; end what owners who are gone still pay for",
            ),
            RQScheduleConfig(
                func="django_cfg.apps.payments.tasks.compare_with_payer", cron="20 4 * * *", queue="default",
                description="Payments: compare every live subscription and open charge with the payer",
            ),
        ]


__all__ = ["PaymentsConfig", "StripeConfig"]
