"""A GitHub for tests: the real client, with the network replaced.

    fake = FakeGitHub()
    fake.add("octo", "site", id=7, files={"proof.txt": "abc"})
    github = fake.client()
    fake.down = True          # every call: GitHubUnavailable
    fake.spent = True         # every call: GitHubRateLimited
    fake.rename("octo", "site", "octo", "new-site")
    fake.rename("octo", "site", "other", "site", owner_id=2)   # transferred: the same repository, another account
"""

from __future__ import annotations

import base64
import json
import time
from collections.abc import Sequence
from typing import Any

import httpx

from .client import API, GitHubClient


class FakeGitHub:
    def __init__(self) -> None:
        self.down = False
        self.spent = False
        self.requests: list[httpx.Request] = []
        self._repositories: dict[int, dict[str, Any]] = {}
        self._files: dict[int, dict[str, str]] = {}
        self._releases: dict[int, list[dict[str, Any]]] = {}
        self._moved: dict[str, int] = {}

    def client(self, token: Any = "test-token", **kwargs: Any) -> GitHubClient:
        return GitHubClient(token, transport=httpx.MockTransport(self._answer), **{"retries": 0, "search_interval": 0, **kwargs})

    def add(self, owner: str, name: str, *, id: int, owner_id: int | None = None, files: dict[str, str] | None = None, release: str | None = None, releases: Sequence[dict[str, Any]] = (), **fields: Any) -> None:
        """``fields``: any field of GitHub's own REST answer, such as ``stargazers_count`` or ``private``.
        ``releases``: newest first, GitHub's own fields, ``tag_name`` at least; ``release`` is short for one full release."""
        self._repositories[id] = {
            "id": id, "node_id": f"R_{id}", "name": name, "owner": {"login": owner, "id": 1000 + id if owner_id is None else owner_id}, "description": None, "homepage": None,
            "html_url": f"https://github.com/{owner}/{name}", "default_branch": "main", "language": None, "license": None, "topics": [],
            "stargazers_count": 0, "forks_count": 0, "open_issues_count": 0, "private": False, "fork": False, "archived": False,
            "created_at": "2026-01-01T00:00:00Z", "pushed_at": "2026-01-02T00:00:00Z", **fields,
        }
        self._files[id] = dict(files or {})
        self._releases[id] = [
            {"id": id * 1000 + n, "name": row["tag_name"], "body": "", "html_url": f"https://github.com/{owner}/{name}/releases/tag/{row['tag_name']}", "published_at": None if row.get("draft") else "2026-01-03T00:00:00Z", "draft": False, "prerelease": False, **row}
            for n, row in enumerate(releases or ([{"id": id, "tag_name": release}] if release else []))
        ]

    def remove(self, id: int) -> None:
        self._repositories.pop(id)

    def rename(self, owner: str, name: str, new_owner: str, new_name: str, *, owner_id: int | None = None) -> None:
        """Without ``owner_id`` the account is the same one under a new login; with it, the repository went to another account."""
        repository = self._by_name(owner, name)
        if repository is None:
            raise KeyError(f"{owner}/{name}")
        self._moved[f"{owner}/{name}".lower()] = repository["id"]
        repository.update(name=new_name, owner={**repository["owner"], "login": new_owner, **({} if owner_id is None else {"id": owner_id})}, html_url=f"https://github.com/{new_owner}/{new_name}")

    def _by_name(self, owner: str, name: str) -> dict[str, Any] | None:
        wanted = f"{owner}/{name}".lower()
        return next((r for r in self._repositories.values() if f"{r['owner']['login']}/{r['name']}".lower() == wanted), None)

    def _answer(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if self.down:
            return httpx.Response(503)
        if self.spent:
            return httpx.Response(403, json={"message": "API rate limit exceeded"}, headers={"x-ratelimit-remaining": "0", "x-ratelimit-reset": str(int(time.time()) + 600)})
        path = request.url.path
        if path == "/graphql":
            return self._nodes(json.loads(request.content))
        if path == "/rate_limit":
            row = {"limit": 5000, "remaining": 5000, "reset": int(time.time()) + 3600}
            return httpx.Response(200, json={"resources": {"core": row, "search": row, "graphql": row}})
        if path == "/search/repositories":
            words = [w.lower() for w in request.url.params["q"].split() if ":" not in w]
            items = [r for r in self._repositories.values() if all(w in f"{r['name']} {r['description'] or ''}".lower() for w in words)]
            return httpx.Response(200, json={"total_count": len(items), "incomplete_results": False, "items": items})
        return self._repository_call(path)

    def _repository_call(self, path: str) -> httpx.Response:
        kind, _, rest = path.strip("/").partition("/")
        missing = httpx.Response(404, json={"message": "Not Found"})
        if kind == "repositories":
            number, _, tail = rest.partition("/")
            repository = self._repositories.get(int(number))
        else:
            owner, name, *more = rest.split("/", 2)
            tail = more[0] if more else ""
            repository = self._by_name(owner, name)
            if repository is None and (moved := self._moved.get(f"{owner}/{name}".lower())) in self._repositories:
                return httpx.Response(301, headers={"location": f"{API}/repositories/{moved}" + (f"/{tail}" if tail else "")})
        if repository is None:
            return missing
        files = self._files[repository["id"]]
        if not tail:
            return httpx.Response(200, json=repository)
        releases = self._releases[repository["id"]]
        if tail == "releases":
            return httpx.Response(200, json=releases)
        full = [row for row in releases if not row["draft"] and not row["prerelease"]]
        if tail == "releases/latest" and full:
            return httpx.Response(200, json=full[0])
        wanted = next((f for f in files if f.lower().startswith("readme")), "") if tail == "readme" else tail.removeprefix("contents/")
        if wanted not in files:
            return missing
        content = base64.encodebytes(files[wanted].encode()).decode()
        return httpx.Response(200, json={"type": "file", "encoding": "base64", "path": wanted, "sha": "0" * 40, "html_url": f"{repository['html_url']}/blob/main/{wanted}", "content": content})

    def _nodes(self, body: dict[str, Any]) -> httpx.Response:
        ids, count_releases = body["variables"]["ids"], "releases" in body["query"]
        by_node = {r["node_id"]: r for r in self._repositories.values()}
        nodes, errors = [], []
        for index, node_id in enumerate(ids):
            r = by_node.get(node_id)
            if r is None:
                nodes.append(None)
                errors.append({"type": "NOT_FOUND", "path": ["nodes", index], "message": "Could not resolve to a node"})
                continue
            nodes.append({
                "id": r["node_id"], "databaseId": r["id"], "name": r["name"], "url": r["html_url"], "description": r["description"], "homepageUrl": r["homepage"],
                "stargazerCount": r["stargazers_count"], "forkCount": r["forks_count"], "isPrivate": r["private"], "isFork": r["fork"], "isArchived": r["archived"],
                "createdAt": r["created_at"], "pushedAt": r["pushed_at"], "owner": {"login": r["owner"]["login"], "databaseId": r["owner"]["id"]},
                "defaultBranchRef": {"name": r["default_branch"]}, "primaryLanguage": {"name": r["language"]} if r["language"] else None,
                "licenseInfo": {"spdxId": r["license"]["spdx_id"], "name": r["license"].get("name", "")} if r["license"] else None,
                "issues": {"totalCount": r["open_issues_count"]}, "pullRequests": {"totalCount": 0}, **({"releases": {"totalCount": len(self._releases[r["id"]])}} if count_releases else {}),
                "repositoryTopics": {"nodes": [{"topic": {"name": topic}} for topic in r["topics"]]},
            })
        return httpx.Response(200, json={"data": {"nodes": nodes}, **({"errors": errors} if errors else {})})
