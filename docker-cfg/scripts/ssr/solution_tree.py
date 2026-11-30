"""Shared committed solution tree policy, without publisher or host configuration."""
from __future__ import annotations

from dataclasses import dataclass
import io
import json
from pathlib import PurePosixPath
import re
import subprocess


@dataclass(frozen=True)
class Entry:
    mode: str
    data: bytes


def require(ok, message):
    if not ok:
        raise SystemExit(message)


TREES = ("django", "frontend")
MAX_FILES = 15000
MAX_BYTES = 128 * 1024 * 1024
# Hidden build inputs are specific exceptions, not a general dot-folder allowlist.
HIDDEN_FILES = {".gitignore", ".dockerignore", ".nvmrc", ".prettierrc"}
HIDDEN_TREES = {"frontend/apps/storybook/.storybook",
                "frontend/apps/storybook/.storybook-contract"}
PRIVATE_NAMES = {"CLAUDE.md", "AGENTS.md", "GEMINI.md", "PACKAGES_STRATEGY.md",
                 "node_modules", "__pycache__", "venv", "htmlcov"}
BUILD_OUTPUTS = {"dist", "build", "storybook-static", "coverage"}
DJANGO_OUTPUTS = {"staticfiles", "media", "logs", "runtime", "vendor", "references"}
REQUIRED = {
    "django/manage.py", "django/pyproject.toml", "django/uv.lock",
    "frontend/package.json", "frontend/pnpm-lock.yaml", "frontend/pnpm-workspace.yaml",
    "frontend/turbo.json", "frontend/apps/demo/package.json",
    "frontend/apps/docs/package.json", "frontend/apps/docs/content/index.mdx",
    "frontend/apps/storybook/package.json",
    "frontend/apps/storybook/.storybook/main.ts",
    "frontend/apps/storybook/.storybook-contract/main.ts",
    "frontend/packages/LICENSE",
}


def git(root, *args, input=None):
    try:
        return subprocess.run(["git", "-C", str(root), *args], input=input,
                              capture_output=True, check=True, timeout=90).stdout
    except (OSError, subprocess.SubprocessError):
        raise SystemExit("Cannot read committed solution source") from None


def exportable(name):
    p = PurePosixPath(name)
    require(bool(p.parts) and not p.is_absolute() and p.as_posix() == name
            and ".." not in p.parts and "\\" not in name
            and not any(ord(c) < 32 for c in name)
            and p.parts[0] in TREES, "Unsafe solution source path")
    # The sample's private project-specific MCP plugin is not its application tools.
    if p.parts[:3] == ("django", "mcp", "plugin"):
        return False
    if len(p.parts) > 1 and p.parts[0] == "django" and p.parts[1] in DJANGO_OUTPUTS:
        return False
    if p.parts[0] == "frontend":
        if len(p.parts) > 1 and p.parts[1] in BUILD_OUTPUTS:
            return False
        if (len(p.parts) > 3 and p.parts[1] in {"apps", "packages", "widgets"}
                and p.parts[3] in BUILD_OUTPUTS):
            return False
    for i, part in enumerate(p.parts):
        if part in PRIVATE_NAMES or part.startswith("@"):
            return False
        if part.startswith("."):
            if part in HIDDEN_FILES and i == len(p.parts) - 1:
                continue
            if "/".join(p.parts[:i + 1]) in HIDDEN_TREES:
                continue
            return False
    return p.suffix.lower() not in {".pem", ".key", ".p12", ".pfx", ".bundle",
                                    ".sqlite", ".sqlite3", ".dump", ".log", ".pyc"}


def validate_path(name):
    require(exportable(name), "Private solution path refused: " + name)
    return PurePosixPath(name)


def read_tree(root, commit, source, *, trees=TREES, required=REQUIRED):
    paths = {}
    total = 0
    prefix = source + "/"
    args = ("ls-tree", "-rlz", commit, "--", *(prefix + name for name in trees))
    for row in git(root, *args).split(b"\0"):
        if not row:
            continue
        meta, raw = row.split(b"\t", 1)
        mode, kind, oid, size = meta.decode("ascii").split()
        name = raw.decode("utf-8")
        require(name.startswith(prefix), "Unexpected solution tree prefix")
        name = name[len(prefix):]
        if not exportable(name):
            continue
        require(kind == "blob" and mode in {"100644", "100755"} and size.isdigit()
                and re.fullmatch(r"[0-9a-f]{40,64}", oid),
                "Unexpected public solution object: " + name)
        size = int(size)
        total += size
        require(total <= MAX_BYTES and len(paths) < MAX_FILES,
                "Public solution exceeds review size limits")
        paths[name] = (mode, oid, size)
    require(required.issubset(paths), "Missing required Django/frontend build inputs")
    # Read selected objects in one bounded batch, never reading excluded env files.
    data = git(root, "cat-file", "--batch",
               input=b"".join(oid.encode() + b"\n" for _, oid, _ in paths.values()))
    stream = io.BytesIO(data)
    entries = {}
    for name, (mode, oid, size) in paths.items():
        require(stream.readline().split() == [oid.encode(), b"blob", str(size).encode()],
                "Unexpected solution Git blob response")
        body = stream.read(size)
        require(len(body) == size and stream.read(1) == b"\n", "Truncated solution Git blob")
        entries[name] = Entry(mode, body)
    require(not stream.read(1), "Unexpected trailing solution Git output")
    return entries


# Platform-native binaries belong in upstream optionalDependencies, not as
# direct cross-platform workspace requirements. This checks declared manifests,
# not the valid per-platform optional snapshots in pnpm-lock.yaml.
DIRECT_PLATFORM_BINARY = re.compile(
    r"(?:^|[-/])(?:darwin|linux|win32|freebsd|android|sunos|openbsd)"
    r"-(?:x64|arm64|ia32|arm|ppc64le|s390x|riscv64)(?:$|[-/])", re.I
)


def check_workspace(entries):
    manifests = {}
    for path, entry in entries.items():
        parts = path.split("/")
        if (len(parts) == 4 and parts[0] == "frontend"
                and parts[1] in {"apps", "packages", "widgets"} and parts[3] == "package.json"):
            pkg = json.loads(entry.data)
            name = pkg.get("name")
            require(isinstance(name, str) and name and name not in manifests,
                    "Invalid or duplicate frontend workspace package")
            manifests[name] = pkg
    root_package = json.loads(entries["frontend/package.json"].data)
    for name, pkg in [("frontend", root_package), *manifests.items()]:
        for group in ("dependencies", "devDependencies", "peerDependencies", "optionalDependencies"):
            for dep, version in pkg.get(group, {}).items():
                if isinstance(version, str) and version.startswith("workspace:"):
                    require(dep in manifests, "Missing frontend workspace dependency: " + name + " -> " + dep)
                if group in {"dependencies", "devDependencies"}:
                    require(not DIRECT_PLATFORM_BINARY.search(dep),
                            "Direct platform-specific frontend dependency: " + name + " -> " + dep)
    require(all(name in manifests for name in
                ("@djangocfg/demo", "@djangocfg/docs", "@djangocfg/storybook")),
            "Incomplete frontend application workspace")
    tasks = json.loads(entries["frontend/turbo.json"].data)["tasks"]
    require(isinstance(tasks, dict), "Invalid canonical Turbo task map")
    for key, config in tasks.items():
        if key.startswith("@") and "#" in key:
            require(key.split("#", 1)[0] in manifests,
                    "Turbo task references absent workspace: " + key)
        if isinstance(config, dict):
            for dependency in config.get("dependsOn", []):
                if isinstance(dependency, str) and dependency.startswith("@") and "#" in dependency:
                    require(dependency.split("#", 1)[0] in manifests,
                            "Turbo dependency references absent workspace: " + dependency)
