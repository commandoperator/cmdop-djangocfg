"""What a database role needs for one purpose of an app, as GRANT statements.

An app keeps ``RIGHTS`` in its ``rights.py``: purpose -> the tables and columns it touches. ``manage.py db_rights`` prints the statements, or
checks a role. For a project whose processes run under narrow roles: a new column that we write is then a line in the output, not a
"permission denied" in production.
"""

from __future__ import annotations

from dataclasses import dataclass
from importlib import import_module
from typing import Iterator

from django.apps import apps
from django.utils.module_loading import module_has_submodule


@dataclass(frozen=True, slots=True)
class Right:
    """One table. ``update`` names fields. PostgreSQL wants UPDATE on some column for a row lock too, and SELECT wherever a row is looked for."""

    model: str
    insert: bool = False
    update: tuple[str, ...] = ()
    delete: bool = False

    def wanted(self) -> Iterator[tuple[str, str, tuple[str, ...]]]:
        """``(privilege, table, columns)``; no columns: the whole table."""
        meta = apps.get_model(self.model)._meta
        yield "SELECT", meta.db_table, ()
        if self.insert:
            yield "INSERT", meta.db_table, ()
        if self.update:
            yield "UPDATE", meta.db_table, tuple(meta.get_field(name).column for name in self.update)
        if self.delete:
            yield "DELETE", meta.db_table, ()


def known() -> dict[str, tuple[Right, ...]]:
    """Every purpose of every installed app: ``cfg_knowledge.write``."""
    found = {}
    for app in apps.get_app_configs():
        if module_has_submodule(app.module, "rights"):
            for purpose, rights in getattr(import_module(f"{app.name}.rights"), "RIGHTS", {}).items():
                found[f"{app.label}.{purpose}"] = rights
    return found


def grants(rights: tuple[Right, ...], role: str, connection) -> list[str]:
    quote = connection.ops.quote_name
    return [
        f"GRANT {privilege}{' (' + ', '.join(map(quote, columns)) + ')' if columns else ''} ON {quote(table)} TO {quote(role)};"
        for right in rights for privilege, table, columns in right.wanted()
    ]


def missing(rights: tuple[Right, ...], role: str, connection) -> list[tuple[str, str, str]]:
    """``(privilege, table, column)`` that the role does not have, by a grant of its own, of a group or of everybody."""
    lacks = []
    quote = connection.ops.quote_name
    with connection.cursor() as cursor:
        for right in rights:
            for privilege, table, columns in right.wanted():
                for column in columns or ("",):
                    if column:
                        cursor.execute("SELECT has_column_privilege(%s, %s, %s, %s)", [role, quote(table), column, privilege])
                    else:
                        cursor.execute("SELECT has_table_privilege(%s, %s, %s)", [role, quote(table), privilege])
                    if not cursor.fetchone()[0]:
                        lacks.append((privilege, table, column))
    return lacks
