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


# This opt-in projection is deliberately smaller than OpenAPI. Unsupported
# serialization/constraints must be reviewed, not silently discarded.
_NAME = re.compile(r"[A-Za-z_][A-Za-z0-9_]{0,63}\Z")
_ID = re.compile(r"[A-Za-z0-9_.:-]{1,128}\Z")
_VALUE = re.compile(r"[A-Za-z0-9._~-]+\Z")
_SAFE_INTEGER = 2**53 - 1
# DRF's regex-path router emits this equivalent UUID lexical constraint
# instead of format: uuid. Match the entire known schema, never infer a
# UUID from a parameter name or accept arbitrary regex constraints.
_UUID_HEX_PATTERN = r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"


def _reviewed_scalar(schema):
    if not isinstance(schema, dict):
        raise ValueError("Reviewed browser parameter requires an inline scalar schema")
    annotations = {"description", "title", "example", "examples", "default", "deprecated"}
    fields = set(schema) - annotations
    if schema.get("nullable") is False:
        fields.discard("nullable")
    if schema.get("type") == "integer" and fields <= {"type", "format", "minimum", "maximum"}:
        lo, hi = schema.get("minimum"), schema.get("maximum")
        fmt = schema.get("format")
        if (
            type(lo) is int and type(hi) is int
            and -_SAFE_INTEGER <= lo <= hi <= _SAFE_INTEGER
            and (fmt in (None, "int64") or (fmt == "int32" and -2**31 <= lo <= hi <= 2**31 - 1))
        ):
            return {"type": "integer", "minimum": lo, "maximum": hi}
    if schema.get("type") == "string":
        if schema.get("format") == "uuid" and fields <= {"type", "format"}:
            return {"type": "string", "format": "uuid"}
        if schema.get("pattern") == _UUID_HEX_PATTERN and fields <= {"type", "pattern", "format"} and schema.get("format") in (None, "uuid"):
            return {"type": "string", "format": "uuid"}
    if schema.get("type") == "string" and fields <= {"type", "enum"}:
        values = schema.get("enum")
        if (
            isinstance(values, list) and 0 < len(values) <= 128
            and all(isinstance(v, str) and len(v) <= 128 and _VALUE.fullmatch(v) and v not in {".", ".."} for v in values)
            and len(set(values)) == len(values)
        ):
            return {"type": "string", "enum": sorted(values)}
    raise ValueError("Unsupported reviewed browser scalar constraints")


def _reviewed_parameters(parameters):
    if not isinstance(parameters, list):
        raise ValueError("Reviewed browser parameters must be a list")
    result = {}
    for parameter in parameters:
        if not isinstance(parameter, dict) or "$ref" in parameter:
            raise ValueError("Reviewed browser parameters require inline declarations")
        name, location = parameter.get("name"), parameter.get("in")
        if not isinstance(name, str) or not _NAME.fullmatch(name) or location not in ("path", "query"):
            raise ValueError("Unsupported reviewed browser parameter location/name")
        if set(parameter) - {"name", "in", "required", "schema", "style", "explode",
                             "allowReserved", "allowEmptyValue", "description", "deprecated", "example", "examples"}:
            raise ValueError("Unsupported reviewed browser parameter fields")
        if (
            parameter.get("style", "simple" if location == "path" else "form")
            != ("simple" if location == "path" else "form")
            or parameter.get("allowReserved", False) is not False
            or parameter.get("allowEmptyValue", False) is not False
            or type(parameter.get("explode", location == "query")) is not bool
            or type(parameter.get("required", False)) is not bool
            or (location == "path" and parameter.get("required") is not True)
        ):
            raise ValueError("Unsupported reviewed browser parameter serialization")
        key = (location, name)
        if key in result:
            raise ValueError("Duplicate reviewed browser parameter")
        result[key] = {"required": parameter.get("required", False),
                       "schema": _reviewed_scalar(parameter.get("schema"))}
    return result


def reviewed_browser_operations(document, *, browser_tags=()):
    """Project an explicit, typed subset; never generate its approval digest.

    The owner must review this output plus any explicit framework operations.
    This is not a permission grant and does not change legacy browserAllow.
    """
    selected = browser_operations(document, browser_tags=browser_tags)
    if not 0 < len(selected) <= 512:
        raise ValueError("Reviewed browser operations must be a bounded nonempty list")
    result, identities, shapes = [], set(), set()
    for entry in selected:
        path, method = entry["path"], entry["method"]
        item = document["paths"][path]
        operation = item[method.lower()]
        try:
            identity = operation.get("operationId")
            if not isinstance(identity, str) or not _ID.fullmatch(identity) or identity in identities:
                raise ValueError("Missing or duplicate reviewed operation identity")
            if "$ref" in item or len(path) > 512:
                raise ValueError("Unsupported reviewed path item")
            parameters = _reviewed_parameters(item.get("parameters", []))
            parameters.update(_reviewed_parameters(operation.get("parameters", [])))
            path_params = {name: value["schema"] for (location, name), value in parameters.items() if location == "path"}
            query = {name: value for (location, name), value in parameters.items() if location == "query"}
            names = re.findall(r"\{([^{}]+)\}", path)
            if set(names) != set(path_params) or len(names) != len(set(names)) or len(path_params) > 32 or len(query) > 32:
                raise ValueError("Untyped, repeated or unused path parameter, or too many parameters")
            shape = (method, re.sub(r"\{[^{}]+\}", "{}", path))
            if shape in shapes:
                raise ValueError("Ambiguous reviewed path shape")
            identities.add(identity)
            shapes.add(shape)
            result.append({"operationId": identity, **entry, "pathParameters": path_params, "query": query})
        except ValueError as exc:
            raise ValueError(f"{method} {path}: {exc}") from exc
    return sorted(result, key=lambda row: row["operationId"])


def render_reviewed_browser_operations(operations):
    return (
        "// Generated candidate operations, NOT an approval. Review and pin the semantic digest separately.\n"
        f"export const reviewedBrowserOperations = {json.dumps(operations, indent=2, sort_keys=True)} as const;\n"
    )
