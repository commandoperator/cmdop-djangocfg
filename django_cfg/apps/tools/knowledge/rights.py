"""Database rights by purpose, for `manage.py db_rights`. Without search by meaning: the index worker and a query by vector touch more tables.

A new write in `services.py` belongs here in the same change; `test_knowledge_rights.py` runs every service under exactly these.
"""

from django_cfg.core.utils.db_rights import Right

_INDEX = ("index_state", "index_operation", "index_started_at")

RIGHTS = {
    "read": tuple(Right(f"cfg_knowledge.{name}") for name in ("Collection", "Document", "Revision", "Chunk")),
    # A person who writes, publishes, hides, confirms and withdraws.
    "write": (
        Right("cfg_knowledge.Collection", insert=True),
        Right("cfg_knowledge.Document", insert=True, update=("is_public", "visibility_changed_by", "visibility_changed_at")),
        Right("cfg_knowledge.Revision", insert=True, update=(
            "state", "reviewer", "reviewed_at", "checked_by", "checked_at", "checked_before_by", "checked_before_at", "withdrawn_by", "withdrawn_at", *_INDEX,
        )),
        Right("cfg_knowledge.Chunk", insert=True),
    ),
}
