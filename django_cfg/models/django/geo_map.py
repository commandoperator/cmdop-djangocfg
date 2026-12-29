"""The outside maps that a project decides to ask for the point of an address: ``GeoConfig(map=...)``."""

from typing import ClassVar
from urllib.parse import unquote, urlsplit

from pydantic import BaseModel, ConfigDict, Field, field_validator

PUBLIC_NOMINATIM = "https://nominatim.openstreetmap.org"
PUBLIC_PHOTON = "https://photon.komoot.io"


def _host(url: str) -> str:
    return (urlsplit(url).hostname or "").lower().rstrip(".")


def _contact_page(value: str) -> str:
    """It is sent with every request, to somebody else's server and its logs."""
    value = value.strip()
    if "@" in unquote(value) or value.lower().startswith("mailto:"):
        raise ValueError("`contact` is a page and never an e-mail address: it is sent with every request. Name the page of the site by which people reach you, like 'https://example.com/contact'.")
    if urlsplit(value).scheme not in ("http", "https") or "." not in _host(value):
        raise ValueError(f"`contact` is the full address of a page, like 'https://example.com/contact'; got {value!r}.")
    if not value.isascii() or not value.isprintable() or any(char in value for char in " ()"):
        raise ValueError("`contact` goes into a header: write the address without spaces, brackets and letters beyond ASCII.")
    return value


def _server(value: str) -> str:
    value = value.strip().rstrip("/")
    if urlsplit(value).scheme not in ("http", "https") or not _host(value):
        raise ValueError(f"`url` is the address of a server, like 'http://nominatim:8080'; got {value!r}.")
    return value


class _Map(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    source: ClassVar[str]  # what an answer says it comes from

    @property
    def host(self) -> str:
        """Names the counter: two ways to one server share it."""
        parts = urlsplit(self.url)
        return f"{_host(self.url)}:{parts.port}" if parts.port else _host(self.url)

    @property
    def job_gap(self) -> float:
        """Seconds between two requests of jobs."""
        return 60 / self.per_minute

    @property
    def people_gap(self) -> float:
        """Seconds after any request before the next one, whoever asks."""
        return self.job_gap


class PublicNominatim(_Map):
    """
    The public server of OpenStreetMap, https://nominatim.openstreetmap.org. Naming it is your decision, and its rules are yours to keep.

    Its rules, https://operations.osmfoundation.org/policies/nominatim/, as read on 2026-12-29:

    - At most one request a second for the whole application, all its users and processes together. django-cfg keeps this.
    - Scripts that run regularly: at most 4 a minute, one thread, on one machine. django-cfg keeps the pace; large lists need a server of your own.
    - Whoever sends the same question again and again may be blocked. django-cfg keeps every answer, and that there was none.
    - The User-Agent names the application. django-cfg sends the project's name and `contact`.
    - No suggestions while somebody types: they are forbidden there, and django-cfg never asks it for them.
    - It must be possible to stop without a new release: the switch GEO_MAP_ENABLED in the admin, Dashboard, Settings.
    - Nothing personal or confidential may be sent. **Only you know that**: do not look up the home address of a customer here.
    - A page that shows the results names OpenStreetMap: `geo_attribution()`.
    - No reselling, no lists of whole towns or postcodes. The rules can change, and access can be withdrawn.

    A block falls on the address of the server: projects on one server share the 4 a minute, so divide it among them with `per_minute`.
    """

    source: ClassVar[str] = "nominatim"

    contact: str = Field(description="A page by which people reach you, never an e-mail address. It is sent with every request.")
    per_minute: int = Field(default=4, ge=1, le=4, description="Requests a minute for jobs. It can be lowered and not raised; people who wait get one a second.")

    _check_contact = field_validator("contact")(_contact_page)

    @property
    def url(self) -> str:
        return PUBLIC_NOMINATIM

    @property
    def people_gap(self) -> float:
        return 1.0


class Nominatim(_Map):
    """A Nominatim server of your own: ``Nominatim(url="http://nominatim:8080", per_minute=600)``. One pace for people and jobs, one request at a time."""

    source: ClassVar[str] = "nominatim"

    url: str = Field(description="Its address, without /search.")
    per_minute: int = Field(default=60, ge=1, le=6000)

    @field_validator("url")
    @classmethod
    def _check_url(cls, value: str) -> str:
        value = _server(value)
        if _host(value) == _host(PUBLIC_NOMINATIM):
            raise ValueError("That is the public server. Use PublicNominatim(contact=...), which keeps its rules.")
        return value


class Photon(_Map):
    """
    Photon (https://photon.komoot.io), which takes typing errors: suggestions while somebody types, and a second map for what the first one missed.

    The public server names no number, only (read on 2026-12-29): be fair, extensive usage will be throttled, and nothing is guaranteed.
    So django-cfg asks it as it asks the public Nominatim: people one a second, jobs `per_minute`. With `url` it is a server of your own, and
    `per_minute` is the one pace for all.
    """

    source: ClassVar[str] = "photon"

    contact: str = Field(description="A page by which people reach you, never an e-mail address. It is sent with every request.")
    url: str = Field(default=PUBLIC_PHOTON, description="Its address, without /api.")
    per_minute: int = Field(default=4, ge=1, le=6000)

    _check_contact = field_validator("contact")(_contact_page)
    _check_url = field_validator("url")(_server)

    @property
    def is_public(self) -> bool:
        return _host(self.url) == _host(PUBLIC_PHOTON)

    @property
    def job_gap(self) -> float:
        return max(super().job_gap, 1.0) if self.is_public else super().job_gap

    @property
    def people_gap(self) -> float:
        return 1.0 if self.is_public else self.job_gap


__all__ = ["PublicNominatim", "Nominatim", "Photon"]
