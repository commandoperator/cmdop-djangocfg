"""Redis-atomic, bounded repetition control for RQ health *logs*, not alerts.

A monitor may run in a different RQ process on every cycle. In-memory
deduplication would re-emit the same error after every worker switch. One
expiring Redis key per queue records the full evaluated breach signature and
last log time; Lua changes it atomically so concurrent workers log once.

The stored SHA-256 contains no job IDs, account data or queue payloads.
All cache failures fail OPEN for breach logging. Telegram cooldown, health
status, metrics and recovery are independent of this best-effort log state.
"""
from __future__ import annotations

import hashlib
import json
import logging
import time

from .evaluator import QueueStatus

logger = logging.getLogger(__name__)

_PREFIX = "dcfg:rq_health:breach_log:"

# Stored value: <64-hex-sha256>:<last-logged-unix-second>.
# Last time is unchanged while an identical breach repeats. A SET/GET pair
# is NOT sufficient because it updates the timestamp on every poll and
# indefinitely postpones reminders. This atomic script changes only when
# the signature differs or the reminder is due.
_SCRIPT = """
local previous = redis.call('GET', KEYS[1])
local current = ARGV[1]
local now = tonumber(ARGV[2])
local interval = tonumber(ARGV[3])
if previous then
    local separator = string.find(previous, ':', 1, true)
    if separator then
        local prior_signature = string.sub(previous, 1, separator - 1)
        local prior_time = tonumber(string.sub(previous, separator + 1))
        if prior_signature == current and prior_time and
           now >= prior_time and now - prior_time < interval then
            return 0
        end
    end
end
redis.call('SET', KEYS[1], current .. ':' .. ARGV[2], 'EX', tonumber(ARGV[4]))
return 1
"""


def _fingerprint(status: QueueStatus) -> str:
    # Include values, thresholds and ALL simultaneous breaches, so worsening
    # failed_count, escalation and a changed threshold always emit a new log.
    evidence = [
        status.label,
        sorted(
            (b.metric, b.value, b.threshold, b.severity.label)
            for b in status.breaches
        ),
    ]
    payload = json.dumps(evidence, separators=(",", ":"), allow_nan=False)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def should_emit_breach_log(
    status: QueueStatus,
    redis_conn,
    interval_sec: int,
    *,
    dry_run: bool = False,
) -> bool:
    """Return whether the current breaches should emit per-metric log lines.

    Healthy evaluations update the stored signature too, ensuring the next
    identical breach after recovery is logged again. No Redis dependency, a
    failed command or a metric collection error all keep old full logging.
    """
    if dry_run or redis_conn is None:
        return True
    if any(b.metric == "collection_error" for b in status.breaches):
        return True

    try:
        interval = max(60, int(interval_sec))
        ttl = max(interval * 2, interval + 60)
        emitted = redis_conn.eval(
            _SCRIPT,
            1,
            _PREFIX + status.queue,
            _fingerprint(status),
            int(time.time()),
            interval,
            ttl,
        )
        if emitted not in (0, 1):
            raise ValueError("unexpected Redis breach-log reply")
        return bool(emitted)
    except Exception as exc:  # log is safety telemetry, so fail OPEN
        # Exception class only: never log Redis connection strings/secrets.
        logger.warning(
            "RQ breach-log coalescing unavailable (%s); emitting full breaches",
            type(exc).__name__,
        )
        return True


__all__ = ["should_emit_breach_log"]
