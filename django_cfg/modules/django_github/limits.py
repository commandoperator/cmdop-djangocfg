"""Rate limits as GitHub reports them, kept per process and per token."""

from __future__ import annotations

import threading
import time
from collections import Counter
from collections.abc import Mapping
from datetime import UTC, datetime

from .exceptions import GitHubRateLimited

#: Calls left untouched in each bucket, for whoever else uses the token.
RESERVE = {"core": 50, "search": 1, "graphql": 50}
#: Without a token there are 60 calls an hour, so a reserve of 50 would leave ten.
RESERVE_ANONYMOUS = {"core": 5, "search": 1, "graphql": 0}


class Limits:
    def __init__(self, reserve: Mapping[str, int] | None):
        self._reserve = reserve
        self._lock = threading.Lock()
        self._seen: dict[tuple[str, int], tuple[int, float]] = {}
        self._closed: dict[int, float] = {}
        self._next_search = 0.0
        self._calls: Counter[str] = Counter()

    def count(self, bucket: str) -> None:
        with self._lock:
            self._calls[bucket] += 1

    def calls(self) -> dict[str, int]:
        with self._lock:
            return dict(self._calls)

    def learn(self, bucket: str, token: str | None, remaining: int, reset: float) -> None:
        with self._lock:
            self._seen[bucket, hash(token)] = remaining, reset

    def before(self, bucket: str, token: str | None) -> None:
        """Refuse a call that would eat the reserve, without making it."""
        now, who = time.time(), hash(token)
        reserve = self._reserve if self._reserve is not None else RESERVE if token else RESERVE_ANONYMOUS
        with self._lock:
            closed_until = self._closed.get(who, 0.0)
            remaining, reset = self._seen.get((bucket, who), (None, 0.0))
        if closed_until > now:
            raise self._error("GitHub asked to slow down", bucket, closed_until)
        if remaining is not None and reset > now and remaining <= reserve.get(bucket, 0):
            raise self._error(f"{remaining} GitHub calls left, kept in reserve", bucket, reset)

    def after(self, bucket: str, token: str | None, headers: Mapping[str, str]) -> None:
        try:
            seen = int(headers["x-ratelimit-remaining"]), float(headers["x-ratelimit-reset"])
        except (KeyError, ValueError):
            return
        self.learn(headers.get("x-ratelimit-resource") or bucket, token, *seen)

    def refusal(self, bucket: str, token: str | None, headers: Mapping[str, str]) -> GitHubRateLimited:
        """The error for an answer that says "too many"; a ``Retry-After`` also closes the client until then."""
        now = time.time()
        try:
            if "retry-after" in headers:
                until = now + max(1, int(headers["retry-after"]))
            elif headers.get("x-ratelimit-remaining") == "0":
                return self._error("the GitHub limit is spent", bucket, float(headers["x-ratelimit-reset"]))
            else:
                until = now + 60  # What GitHub asks for when it gives no time.
        except (KeyError, ValueError):
            until = now + 60
        with self._lock:
            self._closed[hash(token)] = until
        return self._error("GitHub asked to slow down", bucket, until)

    def wait_for_search(self, interval: float) -> None:
        """Hold searches ``interval`` seconds apart; each caller takes its own turn."""
        with self._lock:
            now = time.monotonic()
            turn = max(now, self._next_search)
            self._next_search = turn + interval
        if turn > now:
            time.sleep(turn - now)

    @staticmethod
    def _error(message: str, bucket: str, until: float) -> GitHubRateLimited:
        return GitHubRateLimited(f"{message} ({bucket})", bucket=bucket, retry_at=datetime.fromtimestamp(until, UTC))
