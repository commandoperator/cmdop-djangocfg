"""What `/healthz/ready` looks at, and what its answer means. One place for the plain view and the browsable one."""

import logging
import os
import platform
import socket
import threading
import time
from datetime import datetime
from typing import Any, Dict, Tuple
from uuid import uuid4

import psutil
from django.conf import settings
from django.core.cache import cache
from django.db import DEFAULT_DB_ALIAS, connections

logger = logging.getLogger(__name__)

NO_DATABASE = "django.db.backends.dummy"
CONNECT_TIMEOUT = 3
ANSWER_TIMEOUT = CONNECT_TIMEOUT + 1  # with the connecting, during which Django asks its first questions


def readiness() -> Tuple[Dict[str, Any], int]:
    """`status`, `checks` and `environment` of the answer, and its HTTP status.

    503 "unhealthy" only when the default database does not answer: without it hardly a page works. Another database or the cache away is
    200 "degraded", for a switch that waited for them would keep a whole site back for one part of it.
    """
    checks = {"databases": _check_databases(), "cache": _check_cache(), "system": _check_system_resources()}
    default = checks["databases"]["databases"].get(DEFAULT_DB_ALIAS)
    if default is not None and default["status"] != "healthy":
        status = "unhealthy"
    elif any(checks[name]["status"] != "healthy" for name in ("databases", "cache")):
        status = "degraded"
    else:
        status = "healthy"
    return {
        "status": status,
        "checks": checks,
        "environment": {
            "debug": getattr(settings, "DEBUG", False),
            "django_env": os.getenv("DJANGO_ENV", "development"),
            "python_version": platform.python_version(),
        },
    }, 503 if status == "unhealthy" else 200


def _connection_of_its_own(name: str):
    """A new connection past the pool, which gives up after `CONNECT_TIMEOUT` seconds.

    The pool would wait 30 seconds for a database that is away, and a connection kept from before a restart says nothing about the database now.
    """
    kept = connections[name]
    options = {key: value for key, value in (kept.settings_dict.get("OPTIONS") or {}).items() if key != "pool"}
    if kept.vendor in ("postgresql", "mysql"):
        options["connect_timeout"] = CONNECT_TIMEOUT
    return type(kept)({**kept.settings_dict, "OPTIONS": options}, name)


def _hang_up(conn) -> None:
    """Close the line under a query that gets no answer: a pooler signs one in by itself and may hold the query for minutes."""
    try:
        with socket.socket(fileno=os.dup(conn.connection.fileno())) as line:
            line.shutdown(socket.SHUT_RDWR)
    except (AttributeError, OSError):
        logger.debug("health: this driver has no line to close")  # SQLite has none, and waits for nobody


def _check_databases() -> Dict[str, Any]:
    """Ask each configured database. A project without one has nothing here that could be away."""
    results: Dict[str, Any] = {}
    for name in connections:
        engine = connections[name].settings_dict.get("ENGINE", "unknown")
        if engine == NO_DATABASE:
            continue
        start_time = time.time()
        try:
            conn = _connection_of_its_own(name)
            deadline = threading.Timer(ANSWER_TIMEOUT, _hang_up, [conn])
            deadline.daemon = True
            deadline.start()
            try:
                with conn.cursor() as cursor:
                    cursor.execute("SELECT 1")
                    cursor.fetchone()
            finally:
                deadline.cancel()
                deadline.join()  # not while the line is being closed
                conn.close()
        except Exception as e:
            logger.warning("health: database %s does not answer: %s", name, type(e).__name__)
            results[name] = {"status": "error", "error": type(e).__name__}  # the text may name hosts
            continue
        results[name] = {
            "status": "healthy",
            "response_time_ms": round((time.time() - start_time) * 1000, 2),
            "engine": engine,
        }
    return {
        "status": "healthy" if all(db["status"] == "healthy" for db in results.values()) else "error",
        "databases": results,
        "total_databases": len(results),
    }


def _check_cache() -> Dict[str, Any]:
    """Check cache connectivity and performance."""
    try:
        test_key = f"django_cfg_health_check:{uuid4().hex}"  # its own: two checks at once would read each other's value
        test_value = f"test_{int(time.time())}"

        # Test cache write
        start_time = time.time()
        cache.set(test_key, test_value, timeout=60)
        write_time = (time.time() - start_time) * 1000

        # Test cache read
        start_time = time.time()
        cached_value = cache.get(test_key)
        read_time = (time.time() - start_time) * 1000

        # Cleanup
        cache.delete(test_key)

        if cached_value == test_value:
            return {
                "status": "healthy",
                "write_time_ms": round(write_time, 2),
                "read_time_ms": round(read_time, 2),
                "backend": getattr(settings, "CACHES", {}).get("default", {}).get("BACKEND", "unknown"),
            }
        else:
            return {
                "status": "error",
                "error": "Cache read/write mismatch"
            }

    except Exception as e:
        return {
            "status": "error",
            "error": type(e).__name__
        }


def _check_system_resources() -> Dict[str, Any]:
    """Check system resource usage."""
    try:
        # CPU usage
        cpu_percent = psutil.cpu_percent(interval=None)

        # Memory usage
        memory = psutil.virtual_memory()

        # Disk usage
        disk = psutil.disk_usage('/')

        # System uptime
        boot_time = datetime.fromtimestamp(psutil.boot_time())
        uptime = datetime.now() - boot_time

        return {
            "status": "healthy",
            "cpu": {
                "percent": cpu_percent,
                "count": psutil.cpu_count(),
            },
            "memory": {
                "percent": memory.percent,
                "used_gb": round(memory.used / (1024**3), 2),
                "total_gb": round(memory.total / (1024**3), 2),
            },
            "disk": {
                "percent": round((disk.used / disk.total) * 100, 2),
                "used_gb": round(disk.used / (1024**3), 2),
                "total_gb": round(disk.total / (1024**3), 2),
            },
            "uptime": {
                "days": uptime.days,
                "hours": uptime.seconds // 3600,
                "boot_time": boot_time.isoformat(),
            },
            "process_count": len(psutil.pids()),
        }

    except Exception as e:
        return {
            "status": "error",
            "error": type(e).__name__
        }
