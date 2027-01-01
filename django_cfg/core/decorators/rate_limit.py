"""
Rate Limiting Decorators.

Universal rate limiting for Django views, DRF endpoints, and async handlers that take a connection-like object
(anything with `user_id` / `client_ip`). The realtime WebSocket (`django_realtime`) has no RPC: commands are REST
POSTs, limited here like any view; the socket's own frame limits live in `RealtimeConfig`.
Uses Redis for distributed rate limiting across multiple workers.

Example usage:
    # Django view
    @rate_limit(key='ip', rate='100/hour')
    def my_view(request):
        return JsonResponse({'success': True})

    # DRF ViewSet action
    @action(detail=True, methods=['post'])
    @rate_limit(key='user', rate='60/minute')
    def update_metrics(self, request, pk=None):
        ...

    # Async handler on a connection-like object (user_id / client_ip attributes)
    @rate_limit(key='user', rate='20/minute')
    async def handle_message(conn, params):
        ...
"""

import asyncio
import hashlib
import inspect
import logging
import math
import time
from functools import wraps
from uuid import uuid4
from typing import Any, Callable, Literal, Optional, TypeVar, Union

from django.conf import settings
from django.http import HttpRequest, JsonResponse

logger = logging.getLogger(__name__)

F = TypeVar("F", bound=Callable)

# Rate limit key types
KeyType = Literal["ip", "user", "user_or_ip", "custom"]


class RateLimitExceeded(Exception):
    """Raised when rate limit is exceeded."""

    def __init__(
        self,
        message: str = "Rate limit exceeded",
        limit: int = 0,
        remaining: int = 0,
        reset_in: int = 0,
    ):
        super().__init__(message)
        self.limit = limit
        self.remaining = remaining
        self.reset_in = reset_in


class RateLimitUnavailable(Exception):
    """A strict limit cannot admit an operation without its atomic backend."""


def _parse_rate(rate: str) -> tuple[int, int]:
    """
    Parse rate string into (limit, window_seconds).

    Args:
        rate: Rate string like "100/hour", "60/minute", "10/second"

    Returns:
        Tuple of (limit, window_in_seconds)

    Raises:
        ValueError: If rate format is invalid
    """
    try:
        limit_str, period = rate.split("/")
        limit = int(limit_str)

        # Convert period to seconds
        period_map = {
            "second": 1,
            "sec": 1,
            "s": 1,
            "minute": 60,
            "min": 60,
            "m": 60,
            "hour": 3600,
            "hr": 3600,
            "h": 3600,
            "day": 86400,
            "d": 86400,
        }

        window = period_map.get(period.lower())
        if window is None:
            raise ValueError(f"Unknown period: {period}")

        return limit, window

    except (ValueError, AttributeError) as e:
        raise ValueError(
            f"Invalid rate format '{rate}'. "
            "Expected format: 'limit/period' (e.g., '100/hour', '60/minute')"
        ) from e


def _get_cache_key(
    key_type: KeyType,
    request_or_conn: Any,
    method_name: str,
    custom_key: Optional[str] = None,
    *, verified_visitor: bool = False,
) -> str:
    """
    Generate cache key for rate limiting.

    Args:
        key_type: Type of key to use (ip, user, user_or_ip, custom)
        request_or_conn: Django request, or a connection-like object with `user_id` / `client_ip`
        method_name: Name of the method being rate limited
        custom_key: Custom key value (required if key_type is 'custom')

    Returns:
        Cache key string
    """
    prefix = getattr(settings, 'RATE_LIMIT_KEY_PREFIX', 'ratelimit')

    # Determine the identifier based on key type
    if key_type == "custom":
        if not custom_key:
            raise ValueError("custom_key required when key_type='custom'")
        identifier = custom_key

    elif key_type == "ip":
        identifier = _get_client_ip(request_or_conn, verified_visitor=verified_visitor)

    elif key_type == "user":
        identifier = _get_user_id(request_or_conn)
        if not identifier:
            # Fall back to IP if user not authenticated
            identifier = f"anon:{_get_client_ip(request_or_conn, verified_visitor=verified_visitor)}"

    elif key_type == "user_or_ip":
        user_id = _get_user_id(request_or_conn)
        if user_id:
            identifier = f"user:{user_id}"
        else:
            identifier = f"ip:{_get_client_ip(request_or_conn, verified_visitor=verified_visitor)}"
    else:
        identifier = "unknown"

    # This namespace is derived from the server-owned qualified function name,
    # not user identity or a credential. Keep existing counters across upgrades.
    method_hash = hashlib.md5(method_name.encode(), usedforsecurity=False).hexdigest()[:8]

    return f"{prefix}:{method_hash}:{identifier}"


def _get_client_ip(request_or_conn: Any, *, verified_visitor: bool = False) -> str:
    """Extract client IP from request or connection."""
    # Django HttpRequest
    if hasattr(request_or_conn, 'META'):
        from django_cfg.core.edge import get_client_ip, get_visitor_ip

        accessor = get_visitor_ip if verified_visitor else get_client_ip
        return accessor(request_or_conn) or 'unknown'

    # Connection-like object
    if hasattr(request_or_conn, 'client_ip'):
        return request_or_conn.client_ip or 'unknown'

    # DRF request
    if hasattr(request_or_conn, '_request'):
        return _get_client_ip(request_or_conn._request, verified_visitor=verified_visitor)

    return 'unknown'


def _get_user_id(request_or_conn: Any) -> Optional[str]:
    """Extract user ID from request or connection."""
    # Connection-like object - has user_id directly
    if hasattr(request_or_conn, 'user_id'):
        return str(request_or_conn.user_id) if request_or_conn.user_id else None

    # Django HttpRequest
    if hasattr(request_or_conn, 'user'):
        user = request_or_conn.user
        if hasattr(user, 'is_authenticated') and user.is_authenticated:
            return str(user.pk)

    # DRF request
    if hasattr(request_or_conn, '_request'):
        return _get_user_id(request_or_conn._request)

    return None


def _get_redis_client():
    """Get Redis client from Django cache."""
    try:
        from django.core.cache import cache

        # Check if using django-redis
        if hasattr(cache, 'client'):
            return cache.client.get_client()

        # Try to get Redis client from default cache
        cache_backend = getattr(settings, 'CACHES', {}).get('default', {})
        if 'redis' in cache_backend.get('BACKEND', '').lower():
            return cache.client.get_client()

    except Exception as e:
        logger.warning(f"Could not get Redis client: {e}")

    return None


# Integer microseconds fit exactly in the Redis/Lua double for current Unix
# epochs. Use server time, one unique admitted event, and a single atomic
# decision; denied requests never add members or refresh the key lifetime.
_ATOMIC_ADMISSION = """
local t = redis.call('TIME')
local now = tonumber(t[1]) * 1000000 + tonumber(t[2])
local window = tonumber(ARGV[2]) * 1000000
local limit = tonumber(ARGV[1])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
local count = redis.call('ZCARD', KEYS[1])
local allowed = 0
if redis.call('ZSCORE', KEYS[1], ARGV[3]) then
    -- A transport-level retry of the same EVAL must not charge twice or
    -- extend the original admission. An application retry has a new ID.
    allowed = 1
elseif count < limit then
    redis.call('ZADD', KEYS[1], 'NX', now, ARGV[3])
    redis.call('PEXPIRE', KEYS[1], tonumber(ARGV[2]) * 1000)
    count = count + 1
    allowed = 1
end
local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
if not oldest[2] then return {allowed, 0, tonumber(ARGV[2])} end  -- a limit of 0: nothing is ever admitted
local retry = math.max(1, math.ceil((tonumber(oldest[2]) + window - now) / 1000000))
return {allowed, math.max(0, limit - count), retry}
"""


def check_atomic_rate_limit(key: str, limit: int, window: int) -> tuple[bool, int, int]:
    """Opt-in hard admission using the configured Redis, never a local fallback.

    Use a dedicated stable key for this policy, not a legacy sliding-window
    key. Returns allowed, remaining, seconds until the oldest admission expires.
    Raise RateLimitUnavailable when the result is unknown/unavailable; callers
    must not perform the protected effect or retry an ambiguous admission.
    """
    from redis.exceptions import RedisError

    if not isinstance(key, str) or not key or type(limit) is not int or limit < 1 or type(window) is not int or window < 1:
        raise ValueError("Atomic rate limit requires a key and positive integer limit/window")
    try:
        client = _get_redis_client()
        if client is None:
            raise RateLimitUnavailable("Atomic rate limit backend unavailable")
        allowed, remaining, reset_in = client.eval(
            _ATOMIC_ADMISSION, 1, key, limit, window, uuid4().hex,
        )
        if allowed not in (0, 1) or not 0 <= remaining < limit or not 1 <= reset_in <= window:
            raise RateLimitUnavailable("Invalid atomic admission receipt")
        return bool(allowed), int(remaining), int(reset_in)
    except (RedisError, OSError, ValueError, TypeError) as exc:
        raise RateLimitUnavailable("Atomic rate limit backend unavailable") from exc


def _check_rate_limit_redis(redis_client, key: str, limit: int, window: int) -> tuple[bool, int, int]:
    """(allowed, remaining, seconds until the oldest request leaves the window). A refused request is not counted, so the seconds are true.

    `:v2`: the counters before 2.4.306 hold seconds and refused requests; their keys are left to expire."""
    allowed, remaining, reset_in = redis_client.eval(_ATOMIC_ADMISSION, 1, f"{key}:v2", limit, window, uuid4().hex)
    return bool(allowed), int(remaining), int(reset_in)


def _check_rate_limit_memory(
    key: str,
    limit: int,
    window: int,
) -> tuple[bool, int, int]:
    """
    Check rate limit using in-memory storage (fallback).

    WARNING: This does not work across multiple workers.
    Use Redis in production.
    """
    from django.core.cache import cache

    now = time.time()
    cache_key = f"memory:{key}"

    # Get current state
    state = cache.get(cache_key, {'requests': [], 'window_start': now})

    # Filter requests within window
    window_start = now - window
    state['requests'] = [t for t in state['requests'] if t > window_start]

    current_count = len(state['requests'])
    remaining = max(0, limit - current_count - 1)
    oldest = min(state['requests'], default=now)
    reset_in = max(1, math.ceil(oldest + window - now))

    if current_count >= limit:
        cache.set(cache_key, state, window)
        return False, 0, reset_in

    # Add current request
    state['requests'].append(now)
    cache.set(cache_key, state, window)

    return True, remaining, reset_in


def _check_rate_limit(
    key: str,
    limit: int,
    window: int,
) -> tuple[bool, int, int]:
    """
    Check rate limit using best available backend.

    Returns:
        Tuple of (allowed, remaining, reset_in_seconds)
    """
    redis_client = _get_redis_client()

    if redis_client:
        return _check_rate_limit_redis(redis_client, key, limit, window)
    else:
        logger.warning(
            "Redis not available for rate limiting. "
            "Using in-memory fallback (not suitable for production)."
        )
        return _check_rate_limit_memory(key, limit, window)


def _make_rate_limit_response(
    limit: int,
    remaining: int,
    reset_in: int,
) -> JsonResponse:
    """Create rate limit exceeded response."""
    response = JsonResponse(
        {
            "error": "Rate limit exceeded",
            "detail": f"Too many requests. Try again in {reset_in} seconds.",
            "retry_after": reset_in,
        },
        status=429,
    )

    # Add rate limit headers
    response["X-RateLimit-Limit"] = str(limit)
    response["X-RateLimit-Remaining"] = str(remaining)
    response["X-RateLimit-Reset"] = str(reset_in)
    response["Retry-After"] = str(reset_in)

    return response


def _with_headers(response: Any, limit: int, remaining: int, reset_in: int) -> Any:
    if hasattr(response, '__setitem__'):
        response["X-RateLimit-Limit"] = str(limit)
        response["X-RateLimit-Remaining"] = str(remaining)
        response["X-RateLimit-Reset"] = str(reset_in)
    return response


def _make_unavailable_response() -> JsonResponse:
    response = JsonResponse({"error": "Rate limit unavailable"}, status=503)
    response["Cache-Control"] = "private, no-store"
    response["Retry-After"] = "1"
    return response


def rate_limit(
    key: KeyType = "user_or_ip",
    rate: str = "100/hour",
    custom_key: Optional[str] = None,
    block: bool = True,
    on_exceed: Optional[Callable] = None,
    *, strict: bool = False, methods: tuple[str, ...] | None = None,
    verified_visitor: bool = False,
) -> Callable[[F], F]:
    """
    Universal rate limiting decorator.

    Works with:
    - Django function-based views
    - Django class-based views
    - DRF ViewSet actions
    - Async handlers on a connection-like object

    Args:
        key: Type of key to use for rate limiting:
            - "ip": Rate limit by IP address
            - "user": Rate limit by user ID (falls back to IP for anonymous)
            - "user_or_ip": Use user ID if authenticated, IP otherwise
            - "custom": Use custom_key parameter
        rate: Rate limit string (e.g., "100/hour", "60/minute", "10/second")
        custom_key: Custom key value (required if key="custom")
        block: If True, a view answers 429 when the limit is exceeded, an async one too; an async handler on a
               connection-like object raises RateLimitExceeded.
               If False, set request.rate_limited = True and continue.
        on_exceed: Optional callback when limit exceeded.
                   Called with (request_or_conn, limit, remaining, reset_in)
        strict: Atomically admit via Redis; deny on backend uncertainty. Uses a
                separate explicit rollout key namespace, not legacy counters.
        methods: Charge only these HTTP methods. The view/router must still
                 reject unsupported methods; this is not method authorization.
        verified_visitor: Use the explicitly configured signed visitor IP for
                          IP/anonymous keys; authenticated user keys are unchanged.

    Returns:
        Decorated function

    Example:
        @rate_limit(key='user', rate='20/minute')
        async def ai_chat_send_message(conn, params):
            ...

        @rate_limit(key='ip', rate='5/minute', block=True)
        def login_view(request):
            ...
    """
    limit, window = _parse_rate(rate)
    if strict and (not block or limit < 1):
        raise ValueError("Strict rate limits require blocking and a positive limit")
    if methods is not None:
        if not methods or any(m not in {"GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"} for m in methods):
            raise ValueError("Rate limit methods must be explicit HTTP methods")
        methods = tuple(methods)

    def applies(request):
        if methods is None:
            return True
        method = getattr(request, "method", None)
        if not isinstance(method, str):
            raise TypeError("Method-scoped rate limits require an HTTP request")
        return method in methods

    def check(cache_key):
        if strict:
            # Explicit rollout namespace: never mix second-based legacy
            # entries and microsecond-based atomic entries.
            return check_atomic_rate_limit("atomic:v1:" + cache_key, limit, window)
        return _check_rate_limit(cache_key, limit, window)

    def _refused(limit, remaining, reset_in):
        response = _make_rate_limit_response(limit, remaining, reset_in)
        if strict:
            response["Cache-Control"] = "private, no-store"
        return response

    def decorator(func: F) -> F:
        # Determine if function is async
        is_async = asyncio.iscoroutinefunction(func)

        # Get function name for cache key
        func_name = f"{func.__module__}.{func.__qualname__}"

        if is_async:
            @wraps(func)
            async def async_wrapper(*args, **kwargs):
                # First argument is usually request/conn
                request_or_conn = args[0] if args else None

                # Handle self for methods
                if request_or_conn and hasattr(request_or_conn, '__class__'):
                    if not (hasattr(request_or_conn, 'META') or
                            hasattr(request_or_conn, 'user_id')):
                        # This is 'self', request is second arg
                        request_or_conn = args[1] if len(args) > 1 else None

                if request_or_conn is None:
                    if strict:
                        raise RateLimitUnavailable("Missing strict rate limit identity context")
                    return await func(*args, **kwargs)
                if not applies(request_or_conn):
                    return await func(*args, **kwargs)

                # Generate cache key
                cache_key = _get_cache_key(
                    key, request_or_conn, func_name, custom_key, verified_visitor=verified_visitor
                )

                # Check rate limit
                is_view = hasattr(request_or_conn, 'META')
                try:
                    allowed, remaining, reset_in = await asyncio.to_thread(check, cache_key)
                except RateLimitUnavailable:
                    if is_view:
                        return _make_unavailable_response()
                    raise

                if not allowed:
                    logger.warning(
                        f"Rate limit exceeded for {func_name}: "
                        f"key={cache_key}, limit={limit}/{window}s"
                    )

                    if on_exceed:
                        on_exceed(request_or_conn, limit, remaining, reset_in)

                    if block and is_view:
                        return _refused(limit, remaining, reset_in)
                    if block:
                        raise RateLimitExceeded(
                            message="Rate limit exceeded",
                            limit=limit,
                            remaining=remaining,
                            reset_in=reset_in,
                        )
                    else:
                        # Mark as rate limited but continue
                        if hasattr(request_or_conn, '__dict__'):
                            request_or_conn.rate_limited = True
                            request_or_conn.rate_limit_info = {
                                'limit': limit,
                                'remaining': remaining,
                                'reset_in': reset_in,
                            }

                response = await func(*args, **kwargs)
                return _with_headers(response, limit, remaining, reset_in) if is_view else response

            return async_wrapper  # type: ignore

        else:
            @wraps(func)
            def sync_wrapper(*args, **kwargs):
                # First argument is usually request
                request = args[0] if args else None

                # Handle self for methods
                if request and hasattr(request, '__class__'):
                    if not hasattr(request, 'META'):
                        # This is 'self', request is second arg
                        request = args[1] if len(args) > 1 else None

                if request is None:
                    if strict:
                        return _make_unavailable_response()
                    return func(*args, **kwargs)
                if not applies(request):
                    return func(*args, **kwargs)

                # Generate cache key
                cache_key = _get_cache_key(
                    key, request, func_name, custom_key, verified_visitor=verified_visitor
                )

                # Check rate limit
                try:
                    allowed, remaining, reset_in = check(cache_key)
                except RateLimitUnavailable:
                    return _make_unavailable_response()

                if not allowed:
                    logger.warning(
                        f"Rate limit exceeded for {func_name}: "
                        f"key={cache_key}, limit={limit}/{window}s"
                    )

                    if on_exceed:
                        on_exceed(request, limit, remaining, reset_in)

                    if block:
                        return _refused(limit, remaining, reset_in)
                    else:
                        # Mark as rate limited but continue
                        request.rate_limited = True
                        request.rate_limit_info = {
                            'limit': limit,
                            'remaining': remaining,
                            'reset_in': reset_in,
                        }

                # Add rate limit info to response headers
                return _with_headers(func(*args, **kwargs), limit, remaining, reset_in)

            return sync_wrapper  # type: ignore

    return decorator


# Convenience aliases
ip_rate_limit = lambda rate: rate_limit(key="ip", rate=rate)
user_rate_limit = lambda rate: rate_limit(key="user", rate=rate)


__all__ = [
    "rate_limit",
    "ip_rate_limit",
    "user_rate_limit",
    "RateLimitExceeded",
    "RateLimitUnavailable",
    "check_atomic_rate_limit",
]
