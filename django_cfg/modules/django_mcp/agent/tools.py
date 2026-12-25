"""
Enhanced Model Query Tool for MCP.

Supports:
- Filtering (Django ORM syntax)
- Ordering
- Pagination (limit/offset)
- select_related (FK optimization)
- Aggregations (COUNT, SUM, AVG, MIN, MAX)
- Annotations

Safety:
- Max rows enforced
- Only exposed models allowed
- No raw SQL
"""

import json
import time
from typing import Any, Dict, List

from django.apps import apps
from django.db import models
from django.db.models import Count, Sum, Avg, Min, Max, F

from django_cfg.modules.django_mcp.tools.base import MCPTool
from django_cfg.modules.django_mcp.policy.names import check_names, check_relations
from django_cfg.modules.django_mcp.tools.results import ToolResult
from django_cfg.modules.django_mcp.policy.query import policy_read
from django_cfg.modules.django_mcp.policy.capabilities import unhandled_projection
from django_cfg.modules.django_mcp.tools.serialization import serialize_queryset
from django_cfg.modules.django_mcp.agent.context import AgentQueryContext
from django_cfg.modules.django_mcp.services.redactor import apply_redaction, RedactionMode


# Global context instance (per-request, set by view)
query_context: AgentQueryContext = AgentQueryContext()


class QueryModelTool(MCPTool):
    """
    Query a Django model with filters, ordering, and aggregations.

    Supports safe ORM queries only — no raw SQL.
    """

    read_only = True
    name = "query_model"
    description = (
        "Query a Django model. Supports filtering, ordering, pagination, "
        "select_related for FK optimization, and aggregations. "
        "Use filters like Django ORM: {'field__contains': 'value'}."
    )
    input_schema = {
        "type": "object",
        "properties": {
            "app_label": {"type": "string", "description": "App label (e.g., 'accounts')"},
            "model_name": {"type": "string", "description": "Model name (e.g., 'user')"},
            "filters": {
                "type": "object",
                "description": "Django ORM filter kwargs (e.g., {'is_active': True, 'date__gte': '2024-01-01'})",
            },
            "order_by": {
                "type": "array",
                "items": {"type": "string"},
                "description": "Fields to order by (prefix with '-' for desc)",
            },
            "limit": {"type": "integer", "description": "Max rows (default 50, max 100)"},
            "offset": {"type": "integer", "description": "Pagination offset"},
            "select_related": {
                "type": "array",
                "items": {"type": "string"},
                "description": "FK field names to join (prevents N+1)",
            },
            "prefetch_related": {
                "type": "array",
                "items": {"type": "string"},
                "description": "M2M/reverse FK fields to prefetch",
            },
            "values": {
                "type": "array",
                "items": {"type": "string"},
                "description": "Specific fields to return (omit for all)",
            },
            "aggregate": {
                "type": "object",
                "description": "Aggregations: {'count': '*', 'sum': 'price', 'avg': 'rating'}",
            },
        },
        "required": ["app_label", "model_name"],
    }

    def execute(self, context: Any, arguments: Dict[str, Any]) -> str | ToolResult:
        """Execute the query_model tool."""
        result = policy_read(context, arguments)
        if result is not None:
            return result
        start = time.time()
        app_label = arguments.get("app_label", "")
        model_name = arguments.get("model_name", "")

        # Check if model is exposed
        if not context.config.is_model_exposed(app_label, model_name):
            query_context.record_query(self.name, f"{app_label}.{model_name}", arguments, error="Model not exposed")
            return f"Error: Model '{app_label}.{model_name}' is not exposed to MCP"

        model_config = context.config.get_model_config(app_label, model_name)
        if not model_config:
            query_context.record_query(self.name, f"{app_label}.{model_name}", arguments, error="Config not found")
            return "Error: Model configuration not found"

        # Get model class
        try:
            model = apps.get_model(app_label, model_name)
        except LookupError:
            query_context.record_query(self.name, f"{app_label}.{model_name}", arguments, error="Model not found")
            return f"Error: Model '{app_label}.{model_name}' not found"

        try:
            check_names(
                context.config, model,
                [*(arguments.get("order_by") or ()), *(arguments.get("values") or ()),
                 *(name for name in (arguments.get("aggregate") or {}).values() if name != "*")],
                arguments.get("filters"),
            )
            check_relations(
                context.config, model,
                [*(arguments.get("select_related") or ()), *(arguments.get("prefetch_related") or ())],
            )

            # Build queryset
            qs = model.objects.all()

            # Apply select_related (FK optimization)
            select_related = arguments.get("select_related", [])
            if select_related:
                qs = qs.select_related(*select_related)

            # Apply prefetch_related
            prefetch_related = arguments.get("prefetch_related", [])
            if prefetch_related:
                qs = qs.prefetch_related(*prefetch_related)

            # Apply filters
            filters = arguments.get("filters", {})
            if filters:
                qs = qs.filter(**filters)

            # Apply ordering
            order_by = arguments.get("order_by")
            if order_by:
                qs = qs.order_by(*order_by)

            # Handle aggregations
            aggregate = arguments.get("aggregate")
            if aggregate:
                return self._handle_aggregation(qs, aggregate, app_label, model_name, start, context)

            # Apply limits
            limit = min(arguments.get("limit", 50), model_config.max_results, 100)
            offset = arguments.get("offset", 0)

            if not query_context.can_fetch_rows(limit):
                query_context.record_query(self.name, f"{app_label}.{model_name}", arguments, error="Max rows limit reached")
                return f"Error: Session row limit reached ({query_context.total_rows_fetched}/{query_context.max_total_rows}). Use smaller limit or start new session."

            qs = qs[offset:offset + limit]

            # Execute query
            values = arguments.get("values")
            if values:
                results = list(qs.values(*values))
            else:
                results = self._serialize_queryset(qs, model, model_config.hidden_fields)

            elapsed_ms = (time.time() - start) * 1000
            query_context.record_query(
                self.name, f"{app_label}.{model_name}", arguments, rows=len(results), ms=elapsed_ms
            )

            # Apply redaction
            mode = RedactionMode(context.config.redaction.mode.lower())
            results = apply_redaction(results, mode)

            return json.dumps({
                "count": len(results),
                "model": f"{app_label}.{model_name}",
                "results": results,
                "execution_ms": round(elapsed_ms, 2),
            }, indent=2, default=str)

        except Exception as e:
            elapsed_ms = (time.time() - start) * 1000
            query_context.record_query(self.name, f"{app_label}.{model_name}", arguments, error=str(e), ms=elapsed_ms)
            return f"Error: Query failed — {str(e)}"

    def _handle_aggregation(self, qs, aggregate, app_label, model_name, start, context):
        """Handle aggregate queries (COUNT, SUM, AVG, MIN, MAX)."""
        aggs = {}
        for func, field_name in aggregate.items():
            func = func.lower()
            if func == "count":
                aggs["count"] = Count(field_name if field_name != "*" else "id")
            elif func == "sum":
                aggs["total"] = Sum(field_name)
            elif func == "avg":
                aggs["average"] = Avg(field_name)
            elif func == "min":
                aggs["minimum"] = Min(field_name)
            elif func == "max":
                aggs["maximum"] = Max(field_name)

        if aggs:
            result = qs.aggregate(**aggs)
            elapsed_ms = (time.time() - start) * 1000
            query_context.record_query(self.name, f"{app_label}.{model_name}", {"aggregate": aggregate}, ms=elapsed_ms)
            return json.dumps({"model": f"{app_label}.{model_name}", "aggregates": result}, indent=2, default=str)

        return "Error: No valid aggregations"

    def _serialize_queryset(self, qs, model, hidden_fields):
        """Serialize QuerySet to list of dicts."""
        return serialize_queryset(qs, hidden_fields)


class CountRecordsTool(MCPTool):
    """
    Fast COUNT(*) query without loading records.

    Use this to check how many records match a filter before fetching them.
    """

    read_only = True
    name = "count_records"
    description = (
        "Count records matching a filter without loading them. "
        "Fast COUNT(*) query at the database level."
    )
    input_schema = {
        "type": "object",
        "properties": {
            "app_label": {"type": "string"},
            "model_name": {"type": "string"},
            "filters": {"type": "object", "description": "Django ORM filter kwargs"},
        },
        "required": ["app_label", "model_name"],
    }

    def execute(self, context: Any, arguments: Dict[str, Any]) -> str:
        """Execute the count_records tool."""
        start = time.time()
        app_label = arguments.get("app_label", "")
        model_name = arguments.get("model_name", "")

        if not context.config.is_model_exposed(app_label, model_name):
            return f"Error: Model '{app_label}.{model_name}' is not exposed"

        if unhandled_projection(context, app_label, model_name):
            return "Error: This tool does not enforce scalar model-read policy."

        try:
            model = apps.get_model(app_label, model_name)
        except LookupError:
            return f"Error: Model '{app_label}.{model_name}' not found"

        try:
            qs = model.objects.all()
            filters = arguments.get("filters", {})
            if filters:
                check_names(context.config, model, filters=filters)
                qs = qs.filter(**filters)

            count = qs.count()
            elapsed_ms = (time.time() - start) * 1000
            query_context.record_query(self.name, f"{app_label}.{model_name}", arguments, rows=count, ms=elapsed_ms)

            return json.dumps({
                "model": f"{app_label}.{model_name}",
                "count": count,
                "execution_ms": round(elapsed_ms, 2),
            }, indent=2)

        except Exception as e:
            return f"Error: Count failed — {str(e)}"


def _readable_tables(config) -> tuple[set[str], set[str]]:
    """Tables a raw query may read, and those it may not: a table with a hidden or secret column is closed as a whole, because a query
    can reach a column in more ways than one can list (`SELECT *`, the row itself, JSON of the row)."""
    from django_cfg.modules.django_mcp.policy.names import SECRET_NAMES

    readable, closed = set(), set()
    for model in apps.get_models(include_auto_created=True):
        opts = model._meta
        grant = config.get_model_config(opts.app_label, model.__name__) if config.is_model_exposed(opts.app_label, model.__name__) else None
        hidden = SECRET_NAMES | set(getattr(grant, "hidden_fields", None) or ())
        if grant is None or grant.read_policy is not None or any({f.name, f.attname, f.column} & hidden for f in opts.concrete_fields):
            closed.add(opts.db_table.lower())
        else:
            readable.add(opts.db_table.lower())
    return readable - closed, closed


class RawSQLTool(MCPTool):
    """
    Execute read-only raw SQL queries with AST validation and cost estimation.

    Safety pipeline:
    1. pglast AST validation — only SELECT allowed
    2. EXPLAIN cost estimation — reject expensive queries
    3. Read-only transaction, always rolled back
    4. Max rows enforced
    5. Parameterized queries only
    """

    read_only = True
    name = "raw_sql"
    description = (
        "Execute a raw SQL query (read-only only). "
        "Uses PostgreSQL AST validation and EXPLAIN cost estimation. "
        "Limited to SELECT queries with max 100 rows."
    )
    input_schema = {
        "type": "object",
        "properties": {
            "sql": {"type": "string", "description": "SQL query (SELECT only)"},
            "params": {
                "type": "array",
                "items": {"type": "string"},
                "description": "SQL parameters (prevents injection)",
            },
            "limit": {"type": "integer", "description": "Max rows (default 50, max 100)"},
        },
        "required": ["sql"],
    }

    def execute(self, context: Any, arguments: Dict[str, Any]) -> str:
        """Execute the raw_sql tool with full safety pipeline."""
        from django.db import connection, transaction
        from django_cfg.modules.django_mcp.sql.validator import BLOCKED_TABLES, HAS_PGLAST, SQLValidator
        from django_cfg.modules.django_mcp.sql.cost_estimator import QueryCostEstimator, CostExceededError

        start = time.time()
        sql = arguments.get("sql", "").strip()
        params = list(arguments.get("params") or []) or None  # None: the driver leaves percent signs alone

        if not sql.upper().startswith("SELECT"):
            query_context.record_query(self.name, error="Non-SELECT SQL blocked")
            return "Error: Only SELECT queries are allowed"

        # ── Step 1: AST Validation ──────────────────────────────────────
        # Refused rather than skipped when pglast is absent. Without it the
        # only remaining check is `startswith("SELECT")`, which a data-modifying
        # CTE passes — so skipping here would silently downgrade the tool's
        # advertised safety pipeline to a string prefix.
        if not HAS_PGLAST:
            query_context.record_query(self.name, error="pglast not installed")
            return (
                "Error: raw_sql is unavailable — SQL validation requires pglast. "
                "Install it: pip install 'django-cfg[mcp-sql]'"
            )

        try:
            tables, closed = _readable_tables(context.config)
            if not tables:
                raise ValueError("no model is exposed whose columns may all be read")
            validator = SQLValidator(allowed_tables=tables, blocked_tables=BLOCKED_TABLES | closed)
            if params:
                validator.check_parameters(sql)
            validator.validate_or_raise(sql)
        except Exception as e:
            query_context.record_query(self.name, error=f"AST validation failed: {e}")
            return f"Error: SQL validation failed — {e}"

        # ── Step 2 and 3: cost, then the query, both read-only ──────────
        estimator = QueryCostEstimator(max_cost=50_000, max_rows=10_000)
        try:
            # In a transaction of its own (a savepoint inside a request's), always rolled back: that also takes the settings back.
            with transaction.atomic():
                try:
                    with connection.cursor() as cursor:
                        cursor.execute("SET LOCAL transaction_read_only = on")
                        cursor.execute("SET LOCAL statement_timeout = 5000")
                        cursor.execute("SET LOCAL lock_timeout = 2000")

                        # Set tenant context for RLS
                        if hasattr(context, 'tenant_id') and context.tenant_id:
                            cursor.execute("SELECT set_config('mcp.current_tenant', %s, true)", [str(context.tenant_id)])

                        cost_info = estimator.estimate(sql, tuple(params) if params else None)
                        cursor.execute(sql, params)
                        columns = [col[0] for col in cursor.description]
                        limit = max(1, min(int(arguments.get("limit") or 50), 100))
                        rows = cursor.fetchmany(limit)
                        results = [dict(zip(columns, row)) for row in rows]
                finally:
                    transaction.set_rollback(True)

            elapsed_ms = (time.time() - start) * 1000
            query_context.record_query(
                self.name, rows=len(results), ms=elapsed_ms,
                params={"sql_preview": sql[:200]}
            )

            # Apply redaction
            mode = RedactionMode(context.config.redaction.mode.lower())
            results = apply_redaction(results, mode)

            return json.dumps({
                "count": len(results),
                "results": results,
                "execution_ms": round(elapsed_ms, 2),
                "estimated_cost": cost_info["total_cost"],
                "scan_type": cost_info["scan_type"],
            }, indent=2, default=str)

        except CostExceededError as e:
            query_context.record_query(self.name, error=f"Cost exceeded: {e.hint}")
            return f"Error: Query too expensive — {e.hint} (Cost: {e.cost:.0f}, Limit: {e.threshold:.0f})"
        except Exception as e:
            elapsed_ms = (time.time() - start) * 1000
            query_context.record_query(self.name, error=str(e), ms=elapsed_ms)
            return f"Error: SQL query failed — {str(e)}"


# Global instances
query_model_tool = QueryModelTool()
count_records_tool = CountRecordsTool()
raw_sql_tool = RawSQLTool()
