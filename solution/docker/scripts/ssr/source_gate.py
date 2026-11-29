"""Shared heuristic byte checks for source staging and publication.

These checks are not a substitute for explicit secret and disclosure review.
"""
from __future__ import annotations

from pathlib import Path
import re

_HARD_PATTERNS = [
    re.compile(r"\bsk-or-v1-(?!your|xxx|test|example)[A-Za-z0-9]{24,}"),  # real openrouter
    re.compile(r"\bsk-(?!or-)(?!your|xxx|test|example)[A-Za-z0-9]{32,}"),  # real openai-style
    re.compile(r"\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9_]{16,}\b"),  # Stripe secret/restricted shapes
    re.compile(r"\bghp_[A-Za-z0-9]{36}\b"),             # github PAT
    re.compile(r"\bAKIA[0-9A-Z]{16}\b"),                # aws access key id
    re.compile(r"\bAIza[0-9A-Za-z_-]{35}\b"),           # google api key
    re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
]
_URL_CRED_PATTERNS = [
    re.compile(r"(?:postgres|postgresql|mysql|mongodb)://[^:/\s]+:[^@/\s]+@"),
    re.compile(r"\bredis://:[^@/\s]+@"),
]
# Substrings that mark a connection-string credential as an obvious placeholder.
_PLACEHOLDER_TOKENS = (
    "password@", ":pass@", "your-", "your_", "<", "xxx", "example",
    "changeme", "change-me", "localhost", "127.0.0.1", "user:pass",
    "username:password", "$", "{{", "}}",
)
_SECRET_GATE_ALLOW_SUFFIX = (".example",)
# Filenames that legitimately document secret patterns (the security research).
_SECRET_GATE_ALLOW_NAMES: set[str] = set()

_GATE_SKIP_SUFFIX = (
    ".pyc", ".pyo", ".so", ".o", ".a", ".dylib", ".swp", ".swo",
    ".png", ".jpg", ".jpeg", ".gif", ".ico", ".svg", ".webp", ".woff", ".woff2",
    ".ttf", ".eot", ".zip", ".gz", ".whl", ".lock",
)

def _in_docs(path: Path) -> bool:
    return "docs" in path.parts


def _is_placeholder(line: str) -> bool:
    return any(tok in line.lower() for tok in _PLACEHOLDER_TOKENS)


def _scan_bytes(path: Path, data: bytes, hits: list[tuple[Path, str]], *, in_docs: bool) -> None:
    # Unambiguous secret shapes are checked even in .example and lock files.
    # Other binary formats still need their own artifact/disclosure review.
    text = data.decode("utf-8", errors="ignore")
    for pat in _HARD_PATTERNS:
        if pat.search(text):
            hits.append((path, pat.pattern))
    if (in_docs or path.name.endswith(_SECRET_GATE_ALLOW_SUFFIX)
            or path.name in _SECRET_GATE_ALLOW_NAMES or path.suffix in _GATE_SKIP_SUFFIX):
        return
    for pat in _URL_CRED_PATTERNS:
        for match in pat.finditer(text):
            end = text.find("\n", match.end())
            line = text[text.rfind("\n", 0, match.start()) + 1:end if end >= 0 else len(text)]
            if not _is_placeholder(line):
                hits.append((path, pat.pattern))
                break



_CREDENTIAL_SHAPE = re.compile(
    rb"\b(?:github_pat_|glpat-|xox[bp]-|sk-proj-|sk-ant-)[A-Za-z0-9_-]{25,}\b"
)


def contains_credential_shape(data):
    return _CREDENTIAL_SHAPE.search(data) is not None
