"""What went wrong, kept apart: only ``GitHubNotFound`` says something about the thing you asked for."""

from __future__ import annotations

from datetime import datetime


class GitHubError(Exception):
    """Any failure of a GitHub call. The text never holds a token."""


class GitHubNotFound(GitHubError):
    """GitHub answered that it is not there. A private repository the token cannot see looks the same."""


class GitHubUnavailable(GitHubError):
    """No usable answer: the network, a timeout, 5xx, or an answer that is not what GitHub sends. Says nothing about the thing itself.

    ``status``: GitHub's 5xx, or 0 when there was no answer.
    """

    def __init__(self, message: str, *, status: int = 0):
        super().__init__(message)
        self.status = status


class GitHubRateLimited(GitHubUnavailable):
    """The limit is spent, or down to the client's reserve. ``retry_at`` says when to come back, if GitHub said."""

    def __init__(self, message: str, *, bucket: str = "", retry_at: datetime | None = None):
        super().__init__(message)
        self.bucket = bucket
        self.retry_at = retry_at


class GitHubRefused(GitHubError):
    """GitHub understood and said no: a wrong token (401), no right (403), a bad query (422), a repository closed by law (451)."""

    def __init__(self, message: str, *, status: int = 0):
        super().__init__(message)
        self.status = status
