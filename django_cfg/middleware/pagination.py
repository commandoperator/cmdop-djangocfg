"""
Django CFG Default Pagination Classes

Provides enhanced pagination classes with better response format and schema support.
"""


from types import SimpleNamespace
from typing import Any, Optional

from django.conf import settings
from django.core.paginator import InvalidPage
from rest_framework.exceptions import APIException, NotFound
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response


class _CountlessPage:
    """The minimum Page interface used by DRF links, without any count."""

    def __init__(self, number: int, page_size: int, has_next: bool):
        self.number = number
        self.paginator = SimpleNamespace(per_page=page_size)
        self._has_next = has_next

    def has_next(self):
        return self._has_next

    def has_previous(self):
        return self.number > 1

    def next_page_number(self):
        if not self.has_next():
            raise InvalidPage("That page has no next page")
        return self.number + 1

    def previous_page_number(self):
        if not self.has_previous():
            raise InvalidPage("That page has no previous page")
        return self.number - 1


def is_anonymous(request: Any) -> bool:
    """Nobody signed in and no key. An authenticator may answer ``(None, key)``, and a server's key may give a principal that is no ``User``: both are known callers."""
    return getattr(request, "auth", None) is None and not getattr(getattr(request, "user", None), "is_authenticated", False)


class PageTooDeep(APIException):
    """400, not an empty page: whoever walks a whole list has to notice that it was not the end."""

    status_code = 400
    default_code = "page_too_deep"

    def __init__(self, max_rows: int):
        super().__init__({"detail": f"Without signing in this list shows its first {max_rows} rows. Narrow the search, or sign in.", "code": self.default_code, "max_rows": max_rows})


class DefaultPagination(PageNumberPagination):
    """
    Enhanced default pagination class for django-cfg projects.

    Features:
    - Configurable page size via query parameter
    - Enhanced response format with detailed pagination info
    - Better OpenAPI schema support
    - Consistent error handling
    - A caller who is not signed in and has no key gets at most 100 rows at once (``anonymous_max_page_size``)
    """

    # Opt-in: 'none' avoids the full-table COUNT(*) query. Defaults stay exact.
    count_mode = 'exact'

    # Page size configuration
    page_size = 100
    page_size_query_param = 'page_size'
    max_page_size = 1000  # for a signed-in caller or one with a key

    # For everybody else. None: as `openapi_client.drf_anonymous_max_page_size` (100) and `drf_anonymous_max_rows` (0) say; 0: no limit of its own.
    # Both only lower: a smaller `max_page_size` wins, and the `page_size` of the class itself is the project's word and stays.
    anonymous_max_page_size: Optional[int] = None
    anonymous_max_rows: Optional[int] = None
    # Rows of this list in an hour, on a count of its own. None: `openapi_client.drf_anonymous_rows_per_hour` (0: not counted), one count for all lists.
    anonymous_rows_per_hour: Optional[int] = None

    # Page number configuration
    page_query_param = 'page'

    # Template for invalid page messages
    invalid_page_message = 'Invalid page "{page_number}": {message}.'

    def _anonymous_limit(self, name: str, default: int) -> int:
        own = getattr(self, name)
        return own if own is not None else getattr(settings, "OPENAPI_CLIENT", {}).get(f"drf_{name}", default)

    def get_max_page_size(self, request) -> Optional[int]:
        """The most rows that this caller may ask for at once. Override it for a rule of your own."""
        limit = self._anonymous_limit("anonymous_max_page_size", 100) if is_anonymous(request) else 0
        if not limit:
            return self.max_page_size
        limit = max(limit, self.page_size or 0)
        return min(limit, self.max_page_size) if self.max_page_size else limit

    def get_page_size(self, request):
        ceiling, asked = self.get_max_page_size(request), super().get_page_size(request)
        # An asked size only: without the parameter the class's own size counts.
        return min(asked, ceiling) if asked and ceiling and asked != self.page_size else asked

    def _refuse_too_deep(self, number: int, request) -> None:
        rows = self._anonymous_limit("anonymous_max_rows", 0)
        if rows and (number - 1) * (self.get_page_size(request) or 0) >= rows and is_anonymous(request):
            raise PageTooDeep(rows)

    def _row_budget(self, request, view):
        limit = self._anonymous_limit("anonymous_rows_per_hour", 0)
        if not limit:
            return None
        from .row_budget import RowBudget, is_counted, visitor_key

        if not is_counted(request):
            return None

        said = getattr(settings, "OPENAPI_CLIENT", {})
        who = visitor_key(request, tuple(said.get("drf_anonymous_rows_free") or ()))
        if who is None:
            return None
        if self.anonymous_rows_per_hour is not None:
            who = f"{who}:{type(view or self).__qualname__}"
        return RowBudget(who, limit, bool(said.get("drf_anonymous_rows_watch_only", False)))

    def paginate_queryset(self, queryset, request, view=None):
        """
        Paginate a queryset if required, either returning a page object,
        or `None` if pagination is not configured for this view.
        """
        budget = self._row_budget(request, view)
        if budget is None:
            return self._rows(queryset, request, view)
        budget.check()
        rows = self._rows(queryset, request, view)
        if rows is not None:
            budget.spend(len(rows))
        return rows

    def _rows(self, queryset, request, view=None):
        if self.count_mode == 'exact':
            asked = request.query_params.get(self.page_query_param, '1')
            try:
                number = int(asked)  # as Django's paginator reads it: "+5", " 5" and "0_5" are page 5 too
            except ValueError:
                number = 1
            self._refuse_too_deep(number, request)  # before the query: a deep page is the expensive one
            try:
                rows = super().paginate_queryset(queryset, request, view)
                if rows is not None and asked in self.last_page_strings:
                    self._refuse_too_deep(self.page.number, request)
                return rows
            except InvalidPage as exc:
                msg = self.invalid_page_message.format(
                    page_number=request.query_params.get(self.page_query_param, 1),
                    message=str(exc)
                )
                raise NotFound(msg) from exc

        if self.count_mode != 'none':
            raise ValueError(f"unsupported pagination count_mode: {self.count_mode!r}")
        page_size = self.get_page_size(request)
        if not page_size:
            return None
        raw_number = request.query_params.get(self.page_query_param, '1')
        try:
            if not raw_number or raw_number in self.last_page_strings:
                raise ValueError('page number requires a known total')
            number = int(raw_number)
            if number < 1 or number > (2**63 - 1) // page_size:
                raise ValueError('page number out of range')
        except (ValueError, TypeError) as exc:
            raise NotFound(self.invalid_page_message.format(
                page_number=raw_number, message=str(exc) or 'invalid page number',
            )) from exc

        self._refuse_too_deep(number, request)
        offset = (number - 1) * page_size
        # QuerySet slicing is one SELECT ... LIMIT size+1 OFFSET ...; do not
        # instantiate Django Paginator (which asks for an exact total).
        rows = list(queryset[offset:offset + page_size + 1])
        if number > 1 and not rows:
            raise NotFound(self.invalid_page_message.format(
                page_number=number, message='That page contains no results',
            ))
        self.page = _CountlessPage(number, page_size, len(rows) > page_size)
        self.request = request
        return rows[:page_size]

    def get_paginated_response(self, data):
        """
        Return a paginated style `Response` object with enhanced format.

        Response format:
        {
            "count": 150,           # Total number of items
            "page": 2,              # Current page number
            "pages": 15,            # Total number of pages
            "page_size": 10,        # Items per page
            "has_next": true,       # Whether there is a next page
            "has_previous": true,   # Whether there is a previous page
            "next_page": 3,         # Next page number (null if no next)
            "previous_page": 1,     # Previous page number (null if no previous)
            "results": [...]        # Actual data
        }
        """
        return Response({
            'count': None if self.count_mode == 'none' else self.page.paginator.count,
            'page': self.page.number,
            'pages': None if self.count_mode == 'none' else self.page.paginator.num_pages,
            'page_size': self.page.paginator.per_page,
            'has_next': self.page.has_next(),
            'has_previous': self.page.has_previous(),
            'next_page': self.page.next_page_number() if self.page.has_next() else None,
            'previous_page': self.page.previous_page_number() if self.page.has_previous() else None,
            'results': data,
        })

    def get_paginated_response_schema(self, schema):
        """
        Return the OpenAPI schema for paginated responses.

        This ensures proper API documentation generation.
        """
        count_type = ['integer', 'null'] if self.count_mode == 'none' else 'integer'
        return {
            'type': 'object',
            'required': ['count', 'page', 'pages', 'page_size', 'has_next', 'has_previous', 'results'],
            'properties': {
                'count': {
                    'type': count_type,
                    'description': 'Total number of items across all pages (null in no-count mode)',
                    'example': 150
                },
                'page': {
                    'type': 'integer',
                    'description': 'Current page number (1-based)',
                    'example': 2
                },
                'pages': {
                    'type': count_type,
                    'description': 'Total number of pages (null in no-count mode)',
                    'example': 15
                },
                'page_size': {
                    'type': 'integer',
                    'description': 'Number of items per page',
                    'example': 10
                },
                'has_next': {
                    'type': 'boolean',
                    'description': 'Whether there is a next page',
                    'example': True
                },
                'has_previous': {
                    'type': 'boolean',
                    'description': 'Whether there is a previous page',
                    'example': True
                },
                # OpenAPI 3.1 union form. drf-spectacular's 3.0-style
                # Keep the OpenAPI 3.1 union explicit so Orval's generated Zod
                # schema preserves the nullable wire value instead of emitting
                # ``z.number().optional()`` and reject the legitimate
                # ``null`` we send when there is no next/previous page.
                'next_page': {
                    'type': ['integer', 'null'],
                    'description': 'Next page number (null if no next page)',
                    'example': 3
                },
                'previous_page': {
                    'type': ['integer', 'null'],
                    'description': 'Previous page number (null if no previous page)',
                    'example': 1
                },
                'results': {
                    **schema,
                    'description': 'Array of items for current page'
                },
            },
        }

    def get_html_context(self):
        """
        Return context for HTML template rendering (browsable API).
        """
        if self.count_mode == 'none':
            return {
                'previous_url': self.get_previous_link(),
                'next_url': self.get_next_link(),
                'page_links': [],
                'page_size': self.page.paginator.per_page,
                'total_pages': None,
            }
        base_context = super().get_html_context()
        base_context.update({
            'page_size': self.page.paginator.per_page,
            'total_pages': self.page.paginator.num_pages,
        })
        return base_context


class LargePagination(DefaultPagination):
    """
    Pagination class for large datasets.

    Uses larger page sizes for better performance with big collections.
    """
    page_size = 500
    max_page_size = 2000


class SmallPagination(DefaultPagination):
    """
    Pagination class for small datasets or detailed views.

    Uses smaller page sizes for better user experience.
    """
    page_size = 20
    max_page_size = 100


class NoPagination(PageNumberPagination):
    """
    Pagination class that effectively disables pagination.

    Returns all results in a single page. Use with caution on large datasets.
    """
    page_size = None
    page_size_query_param = None
    max_page_size = None

    def paginate_queryset(self, queryset, request, view=None):
        """
        Don't paginate the queryset, return None to indicate no pagination.
        """
        return None

    def get_paginated_response(self, data):
        """
        Return a non-paginated response.
        """
        return Response(data)

    def get_paginated_response_schema(self, schema):
        """A plain list, as it is answered: a generated client expected `{count, results, ...}`."""
        return schema

    def get_schema_operation_parameters(self, view):
        return []


# class CursorPaginationEnhanced(PageNumberPagination):
#     """
#     Enhanced cursor-based pagination for large datasets.

#     Better performance for large datasets but doesn't support jumping to arbitrary pages.
#     """
#     page_size = 100
#     page_size_query_param = 'page_size'
#     max_page_size = 1000
#     cursor_query_param = 'cursor'
#     ordering = '-created_at'  # Default ordering, should be overridden

#     def get_paginated_response(self, data):
#         """
#         Return cursor-paginated response with enhanced format.
#         """
#         return Response({
#             'next': self.get_next_link(),
#             'previous': self.get_previous_link(),
#             'page_size': self.page_size,
#             'results': data,
#         })

#     def get_paginated_response_schema(self, schema):
#         """
#         Return the OpenAPI schema for cursor-paginated responses.
#         """
#         return {
#             'type': 'object',
#             'required': ['results'],
#             'properties': {
#                 'next': {
#                     'type': 'string',
#                     'nullable': True,
#                     'format': 'uri',
#                     'description': 'URL to next page of results',
#                     'example': 'http://api.example.org/accounts/?cursor=cD0yMDIzLTEyLTE1KzAyJTNBMDA%3D'
#                 },
#                 'previous': {
#                     'type': 'string',
#                     'nullable': True,
#                     'format': 'uri',
#                     'description': 'URL to previous page of results',
#                     'example': 'http://api.example.org/accounts/?cursor=bD0yMDIzLTEyLTEzKzAyJTNBMDA%3D'
#                 },
#                 'page_size': {
#                     'type': 'integer',
#                     'description': 'Number of items per page',
#                     'example': 100
#                 },
#                 'results': {
#                     **schema,
#                     'description': 'Array of items for current page'
#                 },
#             },
#         }


# Export all pagination classes
__all__ = [
    'DefaultPagination',
    'LargePagination',
    'SmallPagination',
    'NoPagination',
]
