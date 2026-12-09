"""The per-client sections of ``/agent-setup/prompt.md``, rendered from the shared client matrix.

``agent-clients.json`` is cmdop's neutral export (``cmdop/agent-catalog/agent-setup.neutral.json``), pinned by
commit in ``agent-clients.PIN`` and never edited here: one source of client facts for both servers (plan
``agent-setup-prompt-v2``, D1). Each client gets the same shape: how to add the server, how sign-in starts, whether a
reload is needed, and the vendor's MCP docs. A client whose add step the matrix does not document is listed with
its gap, never with a guessed recipe. Chat apps come first, in their own block: they cannot change their own
configuration, so the person adds the connector (claude.ai through a prefilled link).

Only the OAuth path is rendered from the matrix; the setup-code path stays in the template (plan slice S2).
"""

from __future__ import annotations

import hashlib
import json
import re
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote

DATA = Path(__file__).with_name("agent-clients.json")
PIN = Path(__file__).with_name("agent-clients.PIN")

# The placeholders a section may use; the token ones belong to the setup-code path and are never rendered here.
_PLACEHOLDER = re.compile(r"\{(alias|name|name:uri|endpoint|endpoint:uri)\}")
_TOKEN_PLACEHOLDER = re.compile(r"\{(header_name|header_value|token_env|token_file|helper_path)\}")


@lru_cache(maxsize=1)
def clients() -> tuple[dict, ...]:
    data = json.loads(DATA.read_text(encoding="utf-8"))
    if data.get("schema") != 1:
        raise ValueError(f"agent-clients.json: unsupported schema {data.get('schema')!r}")
    return tuple(data["clients"])


def pinned_sha256() -> str:
    """The checksum ``agent-clients.PIN`` records for the pinned file."""
    for line in PIN.read_text(encoding="utf-8").splitlines():
        if line.startswith("sha256:"):
            return line.split(":", 1)[1].strip()
    raise ValueError("agent-clients.PIN has no sha256 line")


def data_sha256() -> str:
    return hashlib.sha256(DATA.read_bytes()).hexdigest()


def fill(text: str, values: dict[str, str]) -> str:
    """Fill the matrix placeholders; a token placeholder here is a matrix error, not something to print."""
    if _TOKEN_PLACEHOLDER.search(text):
        raise ValueError(f"token placeholder outside a token entry: {text!r}")
    return _PLACEHOLDER.sub(lambda m: values[m.group(1)], text)


def values_for(name: str, alias: str, endpoint: str) -> dict[str, str]:
    return {
        "name": name,
        "name:uri": quote(name, safe=""),
        "alias": alias,
        "endpoint": endpoint,
        "endpoint:uri": quote(endpoint, safe=""),
    }


def _entry(add: dict) -> str:
    entry = add["entry"]
    if add.get("with"):
        entry = entry.replace("{ ", "{ " + add["with"] + ", ", 1)
    return entry


def chat_block(values: dict[str, str]) -> str:
    """The chat apps (claude.ai, ChatGPT, Gemini): what to give the person instead of changing a configuration."""
    lines = []
    for c in clients():
        add = c.get("add") or {}
        if add.get("kind") != "chat":
            continue
        if add.get("prefilled") and add.get("open"):
            lines.append(
                f"- {add['term']}: give the person this exact link, which opens the Add custom connector form with "
                f"{values['name']} filled in: {fill(add['open'], values)}"
            )
        elif add.get("open"):
            lines.append(
                f"- {add['term']}: tell the person to open {add['open']}, add a custom connector named "
                f"\"{values['name']}\" with the URL {values['endpoint']}, and sign in when asked."
            )
        else:
            lines.append(
                f"- {add['term']}: tell the person to add a custom connector named \"{values['name']}\" with the "
                f"URL {values['endpoint']} in its settings."
            )
    return "\n".join(lines)


def client_sections(values: dict[str, str]) -> str:
    """One short section per client that configures itself (CLIs, editors, desktop agents), in the matrix order.

    A client the matrix knows but documents no add step for keeps a section with its docs (the agent reads them);
    one with neither add step nor docs is only named in the closing line. The matrix's ``gap`` note is research
    jargon for the maintainers, not for the agent, so it is not printed.
    """
    out, unknown = [], []
    for c in clients():
        add = c.get("add")
        if add and add.get("kind") == "chat":
            continue
        if add is None and not c.get("doc"):
            unknown.append(c["name"])
            continue
        rows = []
        if add is None:
            rows.append(f"- Add: its exact step is not documented here; add a remote MCP server named `{values['alias']}` "
                        "at the endpoint in its MCP settings, as its docs describe.")
        elif add["kind"] == "command":
            rows.append(f"- Add: `{fill(add['command'], values)}`")
        elif add["kind"] == "json":
            where = f"`{add['file']}`" if add.get("file") else "its MCP settings file"
            rows.append(f"- Add in {where}, under `{add['container']}`: `{fill(_entry(add), values)}`")
        if c.get("signIn"):
            rows.append(f"- Sign in: {fill(c['signIn'], values)}")
        if c.get("reload"):
            rows.append(f"- Reload: {fill(c['reload'], values)}")
        rows.append(f"- Docs: {c['doc']}")
        out.append(f"### {c['name']}\n\n" + "\n".join(rows))
    if unknown:
        out.append(f"### Any other client ({', '.join(unknown)}, ...)\n\n- Add a remote MCP server named `{values['alias']}` "
                   "at the endpoint in its MCP settings, then sign in when it asks.")
    return "\n\n".join(out)
