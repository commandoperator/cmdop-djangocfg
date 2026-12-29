"""Database rights by purpose, for `manage.py db_rights`. The person and their key are in the accounts app, which these do not cover: every
purpose reads both tables as well. A new write in `connections.py` belongs here in the same change; `test_rights.py` runs each under exactly these.
"""

from django_cfg.core.utils.db_rights import Right

RIGHTS = {
    # A process that only answers the calls of programs that are connected already.
    "calls": (Right("django_cfg_mcp.MCPConnection", update=("last_used_at", "client_name")),),
    # One that connects a program, gives it tokens, lists the connections and ends them.
    "sign_in": (
        Right("django_cfg_mcp.MCPConnection", insert=True, update=("started_at", "client_name", "last_used_at", "ended_at"), delete=True),
        Right("django_cfg_mcp.MCPAuditLog", insert=True),
    ),
}
