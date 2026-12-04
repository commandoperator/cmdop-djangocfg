"""Render the reviewed browser operations from a TypeScript target's OpenAPI slice."""

import json
import re

_METHODS = {"get", "post", "put", "patch", "delete", "head", "options", "trace"}
_SUPPORTED = _METHODS - {"head", "options", "trace"}
_SEGMENT = re.compile(r"(?:[A-Za-z0-9._~-]+|\{[A-Za-z_][A-Za-z0-9_]*\})\Z")


def browser_operations(document, *, browser_tags=()):
    """Collect opt-in method/path pairs and reject missing tags before generation."""
    seen = set()
    configured = set(browser_tags)
    selected = []
    for path, item in sorted(document.get("paths", {}).items()):
        for method, operation in sorted(item.items()):
            if method not in _METHODS or not isinstance(operation, dict):
                continue
            tags = set(operation.get("tags", []))
            seen.update(tags)
            if operation.get("x-cfg-browser") is not True and not configured.intersection(tags):
                continue
            if method not in _SUPPORTED:
                raise ValueError(f"Browser proxy does not support {method.upper()} {path}")
            segments = path[1:].removesuffix("/").split("/")
            if (
                not path.startswith("/")
                or not any(not segment.startswith("{") for segment in segments)
                or any(not _SEGMENT.fullmatch(segment) or segment in {".", ".."} for segment in segments)
            ):
                raise ValueError(f"Browser proxy requires a specific path with simple parameters: {path!r}")
            selected.append({"method": method.upper(), "path": path})
    missing = sorted(configured - seen)
    if missing:
        raise ValueError(f"browser_tags has no matching operation for {', '.join(missing)}")
    return selected


def render_browser_allow(operations):
    return (
        "// Generated from the OpenAPI schema. Review the target tags and operation extensions.\n"
        f"export const browserAllow = {json.dumps(operations, indent=2)} as const;\n"
    )
