"""Field names and filters that a model or a client wrote, checked before they reach the ORM or SQL.

``hidden_fields`` means that nobody learns the value. A list that leaves the column out is not enough: grouping by it, ordering by
it or ``password__startswith`` tells it as well, and a relation leads to models that were never exposed.
"""

from __future__ import annotations

from typing import Iterable, Mapping

from django.core.exceptions import FieldDoesNotExist

#: Never told, also where the project did not hide them.
SECRET_NAMES = frozenset({
    "password", "secret", "secret_key", "api_key", "access_token", "refresh_token", "token", "totp_secret", "backup_codes", "session_key",
    "session_data",
})


RELATION_LOOKUPS = frozenset({"exact", "in", "isnull", "gt", "gte", "lt", "lte"})


class NameRefused(ValueError):
    """The text is for the caller: it names what they wrote, never a value."""


def _hidden(config, model) -> set[str]:
    grant = config.get_model_config(model._meta.app_label, model.__name__)
    return SECRET_NAMES | set(getattr(grant, "hidden_fields", None) or ())


def check_name(config, model, name: str, *, lookups: bool = False):
    """The first field of ``name``, or `NameRefused`. ``lookups``: ``field__gte`` is fine as well."""
    parts = str(name).split("__")
    first, current = None, model
    for index, part in enumerate(parts):
        try:
            field = current._meta.pk if part == "pk" else current._meta.get_field(part)
        except FieldDoesNotExist:
            field = next((f for f in current._meta.concrete_fields if f.attname == part), None)
        if field is None:
            raise NameRefused(f"Unknown field '{name}'")
        if {part, field.name, getattr(field, "attname", field.name)} & _hidden(config, current):
            raise NameRefused(f"Field '{name}' is hidden")
        first = first or field
        if index == len(parts) - 1:
            break
        related = getattr(field, "related_model", None)
        if related is None:
            if lookups:
                return first
            raise NameRefused(f"Unknown field '{name}'")
        following = parts[index + 1]
        known = {f.name for f in related._meta.get_fields()} | {f.attname for f in related._meta.concrete_fields} | {"pk"}
        if following not in known:
            # Django also follows names that no list shows, such as `CustomUser_groups+`, so nothing unknown counts as a lookup.
            if lookups and index + 2 == len(parts) and following in RELATION_LOOKUPS:
                return first
            raise NameRefused(f"Unknown field '{name}'")
        if following not in ("pk", related._meta.pk.name) and not config.is_model_exposed(related._meta.app_label, related.__name__):
            raise NameRefused(f"'{name}' leads to a model that is not exposed")
        current = related
    return first


def check_names(config, model, names: Iterable[str] = (), filters: Mapping | None = None) -> None:
    for name in names:
        if name:
            check_name(config, model, str(name).lstrip("-+"))
    for name in filters or {}:
        check_name(config, model, name, lookups=True)


def check_relations(config, model, names: Iterable[str]) -> None:
    """For ``select_related`` and ``prefetch_related``: only relations between exposed models."""
    for name in names:
        current = model
        for part in str(name).split("__"):
            try:
                related = current._meta.get_field(part).related_model
            except FieldDoesNotExist:
                related = None
            if related is None or not config.is_model_exposed(related._meta.app_label, related.__name__):
                raise NameRefused(f"'{name}' is no relation to an exposed model")
            current = related


__all__ = ["NameRefused", "SECRET_NAMES", "check_name", "check_names", "check_relations"]
