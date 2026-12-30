"""The client: a few reads of the GitHub API over httpx, through the project's egress."""

from __future__ import annotations

import base64
import re
import time
from collections.abc import Callable, Iterable, Mapping
from datetime import UTC, datetime
from itertools import batched
from typing import Any
from urllib.parse import quote

import httpx

from .exceptions import GitHubNotFound, GitHubRefused, GitHubUnavailable
from .limits import Limits
from .types import File, RateBucket, Release, Repository, SearchPage

API = "https://api.github.com"
API_VERSION = "2022-11-28"
TIMEOUT = httpx.Timeout(10.0, connect=5.0)
MAX_REDIRECTS = 5
#: GitHub's own limits: 30 searches a minute with a token, 10 without.
SEARCH_INTERVAL, SEARCH_INTERVAL_ANONYMOUS = 2.1, 6.1
#: GitHub allows 100 but cuts a query after 10 s. Measured 2026-12-22: 50 ordinary repositories take 5-8 s, 50 of the biggest answer 502.
NODES_PER_CALL = 25
#: Longer than GitHub's own 10 s, so its 502 arrives and the batch can be halved.
GRAPHQL_TIMEOUT = httpx.Timeout(20.0, connect=5.0)
#: A batch GitHub chokes on is halved down to this size.
NODES_SMALLEST = 5

_OWNER = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9_-]{0,98}[A-Za-z0-9_])?")
_NAME = re.compile(r"[A-Za-z0-9._-]{1,100}")
_NODES = """query($ids: [ID!]!) { nodes(ids: $ids) { ... on Repository {
  id databaseId name url description homepageUrl stargazerCount forkCount isPrivate isFork isArchived createdAt pushedAt
  owner { login ... on User { databaseId } ... on Organization { databaseId } }
  defaultBranchRef { name } primaryLanguage { name } licenseInfo { spdxId name } repositoryTopics(first: 20) { nodes { topic { name } } }
  issues(states: OPEN) { totalCount } pullRequests(states: OPEN) { totalCount } %s
} } }"""


class GitHubClient:
    """Reads only. Safe to share between threads.

    ``token``: a string, or a function called before each request (a GitHub App's token changes every hour). Without one GitHub allows
    60 calls an hour per address and no GraphQL. ``reserve``: calls to leave in each bucket (``core``, ``search``, ``graphql``).
    ``retries``: repeats after a network failure or a 5xx, with a growing pause. ``transport``: for tests (see ``testing.FakeGitHub``).
    """

    def __init__(
        self,
        token: str | Callable[[], str | None] | None = None,
        *,
        reserve: Mapping[str, int] | None = None,
        retries: int = 2,
        timeout: httpx.Timeout | float = TIMEOUT,
        search_interval: float | None = None,
        transport: httpx.BaseTransport | None = None,
    ):
        from django_cfg.core import egress

        self._token = token
        self._retries = retries
        self._search_interval = search_interval
        self._limits = Limits(reserve)
        route = {"transport": transport} if transport is not None else egress.httpx_kwargs(API)
        self._http = httpx.Client(
            base_url=API, timeout=timeout,
            headers={"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": API_VERSION, "User-Agent": "django-cfg"},
            **route,
        )

    def __enter__(self) -> GitHubClient:
        return self

    def __exit__(self, *exc: object) -> None:
        self.close()

    def close(self) -> None:
        self._http.close()

    # ---- reads -----------------------------------------------------------------------------------------------------

    def repository(self, owner: str, name: str) -> Repository:
        """By name. A renamed or moved repository is found under its old name: compare ``id``, not the name."""
        return self._parse(Repository.from_rest, self._get(self._path(owner, name)))

    def repository_by_id(self, repository_id: int) -> Repository:
        """By the numeric id, which a rename and a transfer keep."""
        return self._parse(Repository.from_rest, self._get(f"/repositories/{int(repository_id)}"))

    @property
    def calls(self) -> dict[str, int]:
        """Requests this client has sent, per bucket, repeats included."""
        return self._limits.calls()

    def repositories(self, node_ids: Iterable[str], *, releases: bool = False, per_call: int = NODES_PER_CALL) -> dict[str, Repository | None]:
        """Many at once by ``node_id``. ``releases`` also counts those, which makes GitHub about twice as slow. ``None`` only where GitHub said "not found"; any other gap raises.

        A batch GitHub answers with 5xx is halved and asked again. Needs a token.
        """
        found: dict[str, Repository | None] = {}
        for ids in batched(dict.fromkeys(node_ids), per_call):
            found.update(self._batch(ids, _NODES % ("releases { totalCount }" if releases else "")))
        return found

    def _batch(self, ids: tuple[str, ...], query: str) -> dict[str, Repository | None]:
        try:
            return self._nodes(ids, query)
        except GitHubUnavailable as exc:
            if exc.status < 500 or len(ids) <= NODES_SMALLEST:
                raise
        middle = len(ids) // 2
        return {**self._batch(ids[:middle], query), **self._batch(ids[middle:], query)}

    def _nodes(self, ids: tuple[str, ...], query: str) -> dict[str, Repository | None]:
        body = self._graphql(query, {"ids": list(ids)}, retries=0 if len(ids) > NODES_SMALLEST else self._retries)
        gone = {tuple(error.get("path") or ()) for error in body.get("errors") or [] if error.get("type") == "NOT_FOUND"}
        nodes = (body.get("data") or {}).get("nodes")
        if not isinstance(nodes, list) or len(nodes) != len(ids):
            raise GitHubUnavailable("GitHub answered without the repositories")
        found: dict[str, Repository | None] = {}
        for index, (node_id, node) in enumerate(zip(ids, nodes, strict=True)):
            if node is None and ("nodes", index) not in gone:
                raise GitHubUnavailable("GitHub left out a repository without saying why")
            if node == {}:
                raise GitHubRefused(f"{node_id} is not a repository")
            found[node_id] = None if node is None else self._parse(Repository.from_graphql, node)
        return found

    def readme(self, owner: str, name: str) -> File:
        return self._file(self._get(f"{self._path(owner, name)}/readme"))

    def file(self, owner: str, name: str, path: str, *, ref: str | None = None) -> File:
        """One file of the default branch (or ``ref``), as it is now: the raw host may be minutes behind. Up to 1 MB."""
        parts = path.strip("/").split("/")
        if any(part in ("", ".", "..") for part in parts):
            raise ValueError(f"Not a path inside a repository: {path!r}")
        return self._file(self._get(f"{self._path(owner, name)}/contents/{quote('/'.join(parts))}", {"ref": ref} if ref else None))

    def latest_release(self, owner: str, name: str) -> Release:
        """The newest full release; ``GitHubNotFound`` when there is none (drafts and pre-releases do not count)."""
        return self._parse(Release.from_rest, self._get(f"{self._path(owner, name)}/releases/latest"))

    def releases(self, owner: str, name: str, *, limit: int = 30) -> tuple[Release, ...]:
        """Up to ``limit`` (1 to 100) in GitHub's order, newest first, in one call; empty when there is none. Pre-releases are among them,
        drafts too where the token may write to the repository: look at ``draft`` and ``prerelease``."""
        if not 1 <= limit <= 100:
            raise ValueError(f"limit is 1 to 100, not {limit}")
        body = self._get(f"{self._path(owner, name)}/releases", {"per_page": limit})
        return self._parse(lambda data: tuple(Release.from_rest(row) for row in data[:limit]), body)

    def search_repositories(self, query: str, *, sort: str | None = None, per_page: int = 30, page: int = 1) -> SearchPage:
        """``sort``: ``stars``, ``forks``, ``updated``; best match without it. Calls are held apart, so this may wait a few seconds."""
        interval = self._search_interval
        if interval is None:
            interval = SEARCH_INTERVAL if self._current_token() else SEARCH_INTERVAL_ANONYMOUS
        self._limits.wait_for_search(interval)
        params = {"q": query, "per_page": per_page, "page": page, **({"sort": sort} if sort else {})}
        body = self._get("/search/repositories", params, bucket="search")
        return self._parse(
            lambda data: SearchPage(data["total_count"], data["incomplete_results"], tuple(Repository.from_rest(item) for item in data["items"])),
            body,
        )

    def rate_limit(self) -> dict[str, RateBucket]:
        """What is left in each bucket. Asking is free, and the client keeps its reserve from then on: ask once before a long batch."""
        body = self._get("/rate_limit", bucket="")
        buckets = self._parse(
            lambda data: {
                bucket: RateBucket(row["limit"], row["remaining"], datetime.fromtimestamp(row["reset"], UTC)) for bucket, row in data["resources"].items()
            },
            body,
        )
        token = self._current_token()
        for bucket, row in buckets.items():
            self._limits.learn(bucket, token, row.remaining, row.resets_at.timestamp())
        return buckets

    # ---- the wire --------------------------------------------------------------------------------------------------

    @staticmethod
    def _path(owner: str, name: str) -> str:
        if not _OWNER.fullmatch(owner) or not _NAME.fullmatch(name) or name in (".", ".."):
            raise ValueError(f"Not a repository name: {owner!r}/{name!r}")
        return f"/repos/{owner}/{name}"

    def _current_token(self) -> str | None:
        return (self._token() if callable(self._token) else self._token) or None

    def _get(self, path: str, params: dict | None = None, *, bucket: str = "core") -> Any:
        return self._call("GET", path, bucket, params=params)

    def _graphql(self, query: str, variables: dict, *, retries: int) -> dict:
        if not self._current_token():
            raise GitHubRefused("GitHub's GraphQL needs a token", status=401)
        body = self._call("POST", "/graphql", "graphql", json={"query": query, "variables": variables}, timeout=GRAPHQL_TIMEOUT, retries=retries)
        if not isinstance(body, dict):
            raise GitHubUnavailable("GitHub answered with something else than expected")
        if any(error.get("type") in ("RATE_LIMITED", "RATE_LIMIT") for error in body.get("errors") or []):
            raise self._limits.refusal("graphql", self._current_token(), {})
        return body

    def _call(self, method: str, path: str, bucket: str, **kwargs: Any) -> Any:
        token = self._current_token()
        if bucket:
            self._limits.before(bucket, token)
        headers = {"Authorization": f"Bearer {token}"} if token else {}
        response = self._send(method, path, bucket or "rate_limit", headers=headers, **kwargs)
        self._limits.after(bucket, token, response.headers)
        status = response.status_code
        if status == 200:
            try:
                return response.json()
            except ValueError:
                raise GitHubUnavailable("GitHub's answer is not JSON") from None
        if status in (404, 410):
            raise GitHubNotFound(f"GitHub has no {path}")
        if status == 429 or (status == 403 and self._says_too_many(response)):
            raise self._limits.refusal(bucket, token, response.headers)
        if status >= 500 or status < 400:
            raise GitHubUnavailable(f"GitHub answered {status}", status=status)
        raise GitHubRefused(f"GitHub refused {path}: {status}", status=status)

    def _send(self, method: str, path: str, bucket: str, *, retries: int | None = None, **kwargs: Any) -> httpx.Response:
        for attempt in range((self._retries if retries is None else retries) + 1):
            if attempt:
                time.sleep(0.5 * 2 ** (attempt - 1))
            try:
                response = self._follow(self._http.build_request(method, path, **kwargs), bucket)
            except httpx.HTTPError as exc:
                failure = GitHubUnavailable(f"GitHub is out of reach: {type(exc).__name__}")
                continue
            if response.status_code < 500:
                return response
            failure = GitHubUnavailable(f"GitHub answered {response.status_code}", status=response.status_code)
        raise failure

    def _follow(self, request: httpx.Request, bucket: str) -> httpx.Response:
        """Redirects by hand (a renamed repository): only to GitHub's API itself, so nobody else is ever asked."""
        for _ in range(MAX_REDIRECTS + 1):
            self._limits.count(bucket)
            response = self._http.send(request)
            following = response.next_request
            if following is None:
                return response
            if (following.url.scheme, following.url.host) != (self._http.base_url.scheme, self._http.base_url.host):
                raise GitHubUnavailable("GitHub's API sent us to another host")
            request = following
        raise GitHubUnavailable("GitHub's API sent us in circles")

    @staticmethod
    def _says_too_many(response: httpx.Response) -> bool:
        headers = response.headers
        return headers.get("x-ratelimit-remaining") == "0" or "retry-after" in headers or "rate limit" in response.text.lower()

    @staticmethod
    def _parse(build: Callable[[Any], Any], data: Any) -> Any:
        try:
            return build(data)
        except (AttributeError, KeyError, TypeError, ValueError) as exc:
            raise GitHubUnavailable(f"GitHub answered with something else than expected: {type(exc).__name__}") from exc

    def _file(self, data: Any) -> File:
        if isinstance(data, list) or (isinstance(data, dict) and data.get("type") != "file"):
            raise GitHubRefused("This path is not a file")
        if isinstance(data, dict) and data.get("encoding") == "none":
            raise GitHubRefused("The file is over 1 MB")
        return self._parse(lambda d: File(d["path"], d["sha"], d["html_url"], base64.b64decode(d["content"])), data)


__all__ = ["GitHubClient"]
