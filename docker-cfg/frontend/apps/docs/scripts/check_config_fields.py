#!/usr/bin/env python3
"""Check that config fields used in the docs exist on the django-cfg Pydantic models.

Scans ``content/**/*.mdx`` (release notes are skipped unless ``--include-releases``) for:

* keyword arguments of calls such as ``ChatConfig(audience="public", ...)`` in fenced code blocks;
* annotated or assigned class attributes of ``class X(DjangoConfig):`` bodies, and of listings of a model
  itself (``class DjangoConfig(BaseModel):``), in fenced code blocks;
* ``Model.field`` references in inline code and code blocks (``ChatProviderConfig.proxy_url``).

Each name must be a model field (or, for ``Model.attr`` references, any attribute of the class).
Run from the repository with the framework importable, for example::

    PYTHONPATH=projects/django-cfg/src python apps/docs/scripts/check_config_fields.py

Exit status 1 when an unknown name is found. Names a page defines on purpose (a custom
field on a user's own ``DjangoConfig`` subclass) are listed in ``ALLOWED``.
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

MODEL_NAMES = (
    "DjangoConfig",
    "ChatConfig",
    "ChatProviderConfig",
    "ChatSpendConfig",
    "ChatHandoffConfig",
    "EgressConfig",
    "ApiKeys",
)

# Optional attributes the framework reads with ``hasattr``/``getattr`` when a project's own subclass declares them.
DUCK_TYPED: set[tuple[str, str]] = {
    ("DjangoConfig", "jwt"),  # JWTConfig: core/generation/integration_generators/api.py
    ("DjangoConfig", "openapi_client"),  # OpenAPIClientConfig: same file, and middleware/user_activity.py
}

# (page relative to content/, model, name): a page that shows a name on purpose although the model has no such field.
ALLOWED: set[tuple[str, str, str]] = {
    ("core/type-safety.mdx", "DjangoConfig", "MY_CUSTOM_SETTING"),  # a project's own extra field
    ("extensions/index.mdx", "DjangoConfig", "leads"),  # "before extensions" legacy example
    ("extensions/index.mdx", "DjangoConfig", "support"),
    ("extensions/migration-guide.mdx", "DjangoConfig", "leads"),
    ("extensions/migration-guide.mdx", "DjangoConfig", "support"),
    ("features/modules/admin-site/index.mdx", "DjangoConfig", "unfold"),  # old name in a rename table
    ("features/modules/admin-site/CHANGELOG.mdx", "DjangoConfig", "unfold"),
    ("features/modules/django-llm/balance-monitoring.mdx", "ApiKeys", "anthropic"),  # "add a provider" walkthrough
    ("configuration/index.mdx", "DjangoConfig", "max_connections"),  # custom field with a validator
    ("core/architecture.mdx", "DjangoConfig", "my_service"),  # a project's own settings group
    ("features/modules/overview.mdx", "DjangoConfig", "my_service"),
    ("guides/django-configuration-problems-solved.mdx", "DjangoConfig", "database_url"),  # custom typed fields
    ("guides/django-configuration-problems-solved.mdx", "DjangoConfig", "max_upload_size"),
}

FENCE = re.compile(r"^```[^\n]*\n(.*?)^```", re.M | re.S)
INLINE = re.compile(r"`([^`\n]+)`")
CALL = re.compile(r"(?<![\w.])(" + "|".join(MODEL_NAMES) + r")\(")
ATTR = re.compile(r"(?<![\w.])(" + "|".join(MODEL_NAMES) + r")\.([A-Za-z_]\w*)")
# ``class X(DjangoConfig):`` (a project's subclass) or ``class DjangoConfig(BaseModel):`` (a listing of the model itself).
CLASS = re.compile(
    r"^([ \t]*)class\s+(?:\w+\(\s*(?:[\w.]+\.)?(" + "|".join(MODEL_NAMES) + r")\s*\)"
    r"|(" + "|".join(MODEL_NAMES) + r")\([^)]*\))\s*:",
    re.M,
)
STRING = re.compile(r'"(?:[^"\\\n]|\\.)*"|\'(?:[^\'\\\n]|\\.)*\'')
KWARG = re.compile(r"^\s*\**([A-Za-z_]\w*)\s*=(?!=)")
MEMBER = re.compile(r"^([A-Za-z_]\w*)\s*(?::[^=]*)?=|^([A-Za-z_]\w*)\s*:")


def load_models() -> dict[str, type]:
    import django_cfg

    return {name: getattr(django_cfg, name) for name in MODEL_NAMES}


def call_args(text: str, start: int) -> str:
    """The text between the parenthesis at ``start`` and its partner (strings and nesting respected)."""
    depth, i, quote = 0, start, ""
    while i < len(text):
        ch = text[i]
        if quote:
            if ch == "\\":
                i += 2
                continue
            if text.startswith(quote, i):
                i += len(quote)
                quote = ""
                continue
        elif ch in "\"'":
            quote = ch * 3 if text.startswith(ch * 3, i) else ch
            i += len(quote)
            continue
        elif ch == "#":
            nl = text.find("\n", i)
            i = len(text) if nl < 0 else nl
            continue
        elif ch in "([{":
            depth += 1
        elif ch in ")]}":
            depth -= 1
            if depth == 0:
                return text[start + 1:i]
        i += 1
    return text[start + 1:]


def top_level_parts(args: str) -> list[str]:
    parts, depth, cur, quote, i = [], 0, [], "", 0
    while i < len(args):
        ch = args[i]
        if quote:
            cur.append(ch)
            if ch == "\\" and i + 1 < len(args):
                cur.append(args[i + 1])
                i += 2
                continue
            if args.startswith(quote, i):
                cur.append(args[i + 1:i + len(quote)])
                i += len(quote)
                quote = ""
                continue
        elif ch in "\"'":
            quote = ch * 3 if args.startswith(ch * 3, i) else ch
            cur.append(quote)
            i += len(quote)
            continue
        elif ch == "#":
            nl = args.find("\n", i)
            i = len(args) if nl < 0 else nl
            continue
        elif ch in "([{":
            depth += 1
        elif ch in ")]}":
            depth -= 1
        elif ch == "," and depth == 0:
            parts.append("".join(cur))
            cur = []
            i += 1
            continue
        cur.append(ch)
        i += 1
    parts.append("".join(cur))
    return parts


def class_members(block: str) -> list[tuple[str, str]]:
    """(model, name) for the first-level members of ``class X(Model):`` bodies."""
    out = []
    lines = block.splitlines()
    for m in CLASS.finditer(block):
        base_indent = len(m.group(1).expandtabs())
        line_no = block.count("\n", 0, m.start())
        body_indent = None
        depth = 0
        in_doc = ""
        for line in lines[line_no + 1:]:
            stripped = line.strip()
            if in_doc:
                if in_doc in stripped:
                    in_doc = ""
                continue
            if stripped.startswith(('"""', "'''")):
                quote = stripped[:3]
                if stripped.count(quote) == 1:
                    in_doc = quote
                continue
            if not stripped or stripped.startswith("#"):
                continue
            indent = len(line) - len(line.lstrip())
            if indent <= base_indent:
                break
            if body_indent is None:
                body_indent = indent
            if indent == body_indent and depth == 0:
                stripped = line.strip()
                if stripped in ("pass", "...") or stripped.startswith(("def ", "async def ", "@", "class ", "return ", "if ", "for ", "model_config")):
                    pass
                else:
                    mm = MEMBER.match(stripped)
                    if mm and not (mm.group(1) or mm.group(2)).startswith("_"):  # PrivateAttr
                        out.append((m.group(2) or m.group(3), mm.group(1) or mm.group(2)))
            code = STRING.sub("", line.split(" #", 1)[0])
            depth += code.count("(") + code.count("[") + code.count("{")
            depth -= code.count(")") + code.count("]") + code.count("}")
            depth = max(depth, 0)
    return out


def scan(text: str):
    """Yield (kind, model, name, snippet, line of the code block or inline span)."""
    def line_of(offset: int) -> int:
        return text.count("\n", 0, offset) + 1

    for fence in FENCE.finditer(text):
        block, at = fence.group(1), line_of(fence.start())
        for m in CALL.finditer(block):
            args = call_args(block, m.end() - 1)
            for part in top_level_parts(args):
                km = KWARG.match(part)
                if km and not part.lstrip().startswith("**"):
                    yield "kwarg", m.group(1), km.group(1), f"{m.group(1)}({km.group(1)}=...)", at + block.count("\n", 0, m.start())
        for model, name in class_members(block):
            yield "member", model, name, f"class ...({model}): {name}", at
        for m in ATTR.finditer(block):
            yield "attr", m.group(1), m.group(2), m.group(0), at + block.count("\n", 0, m.start())
    fenced = [(f.start(), f.end()) for f in FENCE.finditer(text)]
    for span in INLINE.finditer(text):
        if any(a <= span.start() < b for a, b in fenced):
            continue
        code, at = span.group(1), line_of(span.start())
        for m in ATTR.finditer(code):
            yield "attr", m.group(1), m.group(2), m.group(0), at
        for m in CALL.finditer(code):
            args = call_args(code, m.end() - 1)
            for part in top_level_parts(args):
                km = KWARG.match(part)
                if km:
                    yield "kwarg", m.group(1), km.group(1), f"{m.group(1)}({km.group(1)}=...)", at


def main() -> int:
    here = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--content", type=Path, default=here.parent / "content")
    parser.add_argument("--include-releases", action="store_true", help="also check updates/releases (historical pages)")
    args = parser.parse_args()

    models = load_models()
    problems, checked = [], 0
    for path in sorted(args.content.rglob("*.mdx")):
        rel = path.relative_to(args.content).as_posix()
        if not args.include_releases and rel.startswith("updates/releases/"):
            continue
        text = path.read_text(encoding="utf-8")
        seen = set()
        for kind, model, name, snippet, line in scan(text):
            key = (kind, model, name)
            if key in seen:
                continue
            seen.add(key)
            checked += 1
            cls = models[model]
            fields = cls.model_fields
            ok = name in fields if kind != "attr" else (name in fields or hasattr(cls, name))
            ok = ok or (model, name) in DUCK_TYPED
            if not ok and (rel, model, name) not in ALLOWED:
                problems.append(f"{rel}:{line}: {snippet}: '{name}' is not a field of {model}")
    for p in problems:
        print(p)
    print(f"check_config_fields: checked={checked} unknown={len(problems)} models={','.join(MODEL_NAMES)}")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
