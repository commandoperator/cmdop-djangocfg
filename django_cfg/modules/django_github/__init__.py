"""django_github: a typed client that only reads GitHub.

    from django_cfg.modules.django_github import GitHubClient, GitHubNotFound

    with GitHubClient(token=lambda: settings.GITHUB_TOKEN) as github:
        repository = github.repository("django", "django")

No models and no settings: who controls a repository, what to store and for how long is the project's own question.
"""

from .client import GitHubClient
from .exceptions import (
    GitHubError,
    GitHubNotFound,
    GitHubRateLimited,
    GitHubRefused,
    GitHubUnavailable,
)
from .types import File, RateBucket, Release, Repository, SearchPage

__all__ = [
    "File", "GitHubClient", "GitHubError", "GitHubNotFound", "GitHubRateLimited", "GitHubRefused", "GitHubUnavailable",
    "RateBucket", "Release", "Repository", "SearchPage",
]
