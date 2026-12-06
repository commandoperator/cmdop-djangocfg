"""Read complete Notion data sources for export and reconciliation."""

from __future__ import annotations

from collections.abc import Iterable, Iterator, Mapping
from typing import Any

from ..exceptions import IncompleteDataSourceRead
from .mapping import plain
from .throttle import Throttle


def iter_page_properties(client, throttle: Throttle, data_source: str) -> Iterator[tuple[str, dict[str, Any]]]:
    """Yield page IDs and their properties. A later request can still fail."""
    seen_cursors: set[str] = set()
    params: dict[str, Any] = {"page_size": 100}
    while True:
        response = throttle.call(client.data_sources.query, data_source, **params)
        if (
            not isinstance(response, Mapping)
            or not isinstance(response.get("results"), list)
            or not isinstance(response.get("has_more"), bool)
        ):
            raise IncompleteDataSourceRead("Notion returned an invalid data source page.")
        status = response.get("request_status")
        if status is not None and (not isinstance(status, Mapping) or status.get("type") != "complete"):
            raise IncompleteDataSourceRead("Notion returned an incomplete data source query.")

        if response["has_more"]:
            cursor = response.get("next_cursor")
            if not isinstance(cursor, str) or not cursor.strip() or cursor in seen_cursors:
                raise IncompleteDataSourceRead("Notion returned a missing or repeated pagination cursor.")
            seen_cursors.add(cursor)
            params["start_cursor"] = cursor

        for page in response["results"]:
            if not isinstance(page, Mapping):
                raise IncompleteDataSourceRead("Notion returned an invalid data source row.")
            page_id = page.get("id")
            properties = page.get("properties")
            if not isinstance(page_id, str) or not page_id.strip() or not isinstance(properties, dict):
                raise IncompleteDataSourceRead("Notion returned an invalid data source row.")
            yield page_id, properties

        if not response["has_more"]:
            return


def read_data_source_rows(
    client, throttle: Throttle, data_source: str, columns: Iterable[str],
) -> dict[str, dict[str, str]]:
    """Read selected text properties by page ID. Return only after the entire query succeeds."""
    names = (columns,) if isinstance(columns, str) else tuple(columns)
    rows = {}
    for page_id, properties in iter_page_properties(client, throttle, data_source):
        if page_id in rows:
            raise IncompleteDataSourceRead("Notion returned a repeated page ID.")
        rows[page_id] = {name: plain(properties.get(name, {})) for name in names}
    return rows
