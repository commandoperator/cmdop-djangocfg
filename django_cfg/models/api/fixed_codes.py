"""Fixed sign-in codes for accounts that cannot read their mail: a store's reviewer, an automated check."""

from __future__ import annotations

from datetime import date
from typing import ClassVar

from pydantic import Field, PrivateAttr, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class TestAccountsConfig(BaseSettings):
    """One fixed code for each test account. From the environment: `TEST_ACCOUNTS__CODES`.

    An account signs in with its code only when all of this holds: it is named here, `is_test_account` is ticked, and it is
    neither staff nor superuser. Without a code here a ticked account signs in like any other, with a code from its mail.

    Example:
        ```bash
        TEST_ACCOUNTS__CODES=review-ios@example.com=482917,review-android@example.com=730554
        ```
    """

    __test__: ClassVar[bool] = False  # not a pytest class

    model_config = SettingsConfigDict(env_prefix="TEST_ACCOUNTS__", extra="ignore", hide_input_in_errors=True)

    codes: SecretStr = Field(default=SecretStr(""), description="email=code, comma-separated; 4 to 6 digits, as many as OTP_CODE_LENGTH")
    wrong_tries_a_day: int | None = Field(
        default=None, ge=1, le=200,
        description="Wrong codes a day on one of these accounts, for the days of a store's review; None = as for everybody (OTP_DAILY_WRONG_TRIES, 15). When set, no "
        "network may use more than 5 of them. With four digits, 60 a day are a chance of 0.6 % each day that somebody guesses the code",
    )
    wrong_tries_until: date | None = Field(
        default=None, description="The last day (UTC) of wrong_tries_a_day, which needs it; after it everybody's limit holds again by itself",
    )
    _by_email: dict[str, str] = PrivateAttr(default_factory=dict)

    def model_post_init(self, context) -> None:
        if self.wrong_tries_a_day is not None and self.wrong_tries_until is None:
            raise ValueError("test_accounts.wrong_tries_a_day needs wrong_tries_until, the last day of the review (YYYY-MM-DD)")
        for number, part in enumerate((p.strip() for p in self.codes.get_secret_value().split(",") if p.strip()), start=1):
            email, _, code = (piece.strip() for piece in part.rpartition("="))
            # Neither the code nor the line may stand in the error: it ends in a log.
            if email.count("@") != 1:
                raise ValueError(f"test_accounts.codes: entry {number} is not email=code")
            if not (code.isascii() and code.isdigit() and 4 <= len(code) <= 6):
                raise ValueError(f"test_accounts.codes: the code of entry {number} must be 4 to 6 digits")
            if len(set(code)) == 1 or code in "0123456789" or code in "9876543210":
                raise ValueError(f"test_accounts.codes: the code of entry {number} is one that everybody tries first")
            if email.lower() in self._by_email:
                raise ValueError(f"test_accounts.codes: entry {number} names an address twice")
            self._by_email[email.lower()] = code

    def code_for(self, email: str) -> str | None:
        return self._by_email.get((email or "").strip().lower())

    def raised_total(self, today: date) -> int | None:
        """The day's total for these accounts while a review lasts, else None."""
        return self.wrong_tries_a_day if self.wrong_tries_until and today <= self.wrong_tries_until else None

    @property
    def emails(self) -> list[str]:
        return list(self._by_email)

    @property
    def lengths(self) -> set[int]:
        return {len(code) for code in self._by_email.values()}


__all__ = ["TestAccountsConfig"]
