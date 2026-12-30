"""What the client returns. Frozen, and only the fields GitHub documents."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Any


def _time(value: Any) -> datetime | None:
    return datetime.fromisoformat(value) if value else None


def _license(value: Any) -> dict[str, str]:
    found = (value or {}).get("spdx_id") or (value or {}).get("spdxId") or ""
    return {"license": "" if found == "NOASSERTION" else found, "license_name": (value or {}).get("name") or ""}


@dataclass(frozen=True, slots=True)
class Permissions:
    """What the owner of the token may do with a repository."""

    admin: bool
    maintain: bool
    push: bool
    triage: bool
    pull: bool

    @classmethod
    def from_rest(cls, data: Any) -> Permissions | None:
        # Rights are given on a clear word only: anything but a literal true is no.
        return cls(*(data.get(name) is True for name in cls.__slots__)) if isinstance(data, dict) else None


@dataclass(frozen=True, slots=True)
class Repository:
    """``id`` and ``node_id`` survive a rename and a transfer; ``owner`` and ``name`` do not. Store an id."""

    id: int
    node_id: str
    owner: str
    owner_id: int | None
    name: str
    description: str
    homepage: str
    url: str
    default_branch: str
    language: str
    license: str  #: SPDX id, or "" when GitHub does not recognise the text
    license_name: str  #: GitHub's words, "Other" for an unrecognised one
    topics: tuple[str, ...]
    stars: int
    forks: int
    open_issues: int  #: issues and pull requests together, as GitHub counts them
    private: bool
    fork: bool
    archived: bool
    created_at: datetime | None
    pushed_at: datetime | None
    releases: int | None = None  #: only from ``repositories(..., releases=True)``
    permissions: Permissions | None = None  #: ``None``: GitHub did not say, as in ``repositories()`` and without a token

    @property
    def full_name(self) -> str:
        return f"{self.owner}/{self.name}"

    @classmethod
    def from_rest(cls, data: dict) -> Repository:
        return cls(
            id=data["id"], node_id=data["node_id"], owner=data["owner"]["login"], owner_id=data["owner"]["id"], name=data["name"],
            description=data.get("description") or "", homepage=data.get("homepage") or "", url=data["html_url"],
            default_branch=data.get("default_branch") or "", language=data.get("language") or "", **_license(data.get("license")),
            topics=tuple(data.get("topics") or ()), stars=data["stargazers_count"], forks=data["forks_count"], open_issues=data["open_issues_count"],
            private=data["private"], fork=data["fork"], archived=data["archived"],
            created_at=_time(data.get("created_at")), pushed_at=_time(data.get("pushed_at")), permissions=Permissions.from_rest(data.get("permissions")),
        )

    @classmethod
    def from_graphql(cls, data: dict) -> Repository:
        return cls(
            id=data["databaseId"], node_id=data["id"], owner=data["owner"]["login"], owner_id=data["owner"].get("databaseId"), name=data["name"],
            description=data.get("description") or "", homepage=data.get("homepageUrl") or "", url=data["url"],
            default_branch=(data.get("defaultBranchRef") or {}).get("name") or "", language=(data.get("primaryLanguage") or {}).get("name") or "",
            **_license(data.get("licenseInfo")), topics=tuple(node["topic"]["name"] for node in data["repositoryTopics"]["nodes"]),
            stars=data["stargazerCount"], forks=data["forkCount"],
            open_issues=data["issues"]["totalCount"] + data["pullRequests"]["totalCount"], releases=(data.get("releases") or {}).get("totalCount"), private=data["isPrivate"], fork=data["isFork"], archived=data["isArchived"],
            created_at=_time(data.get("createdAt")), pushed_at=_time(data.get("pushedAt")),
        )


@dataclass(frozen=True, slots=True)
class File:
    path: str
    sha: str
    url: str
    content: bytes

    @property
    def text(self) -> str:
        return self.content.decode("utf-8", errors="replace")


@dataclass(frozen=True, slots=True)
class Release:
    id: int
    tag: str
    name: str
    body: str
    url: str
    published_at: datetime | None  #: ``None`` for a draft
    draft: bool = False
    prerelease: bool = False

    @classmethod
    def from_rest(cls, data: dict) -> Release:
        return cls(
            id=data["id"], tag=data["tag_name"], name=data.get("name") or "", body=data.get("body") or "", url=data["html_url"],
            published_at=_time(data.get("published_at")), draft=bool(data.get("draft")), prerelease=bool(data.get("prerelease")),
        )


@dataclass(frozen=True, slots=True)
class SearchPage:
    #: GitHub gives at most the first 1,000 results of a search, whatever ``total`` says.
    total: int
    #: GitHub ran out of time: the page is real, the list is not whole.
    incomplete: bool
    repositories: tuple[Repository, ...]


@dataclass(frozen=True, slots=True)
class RateBucket:
    limit: int
    remaining: int
    resets_at: datetime
