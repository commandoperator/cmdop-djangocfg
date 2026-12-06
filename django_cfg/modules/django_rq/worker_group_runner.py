"""Supervise reserved native RQ workers in one dedicated container."""

from __future__ import annotations

import logging
import signal
import subprocess
import threading
import time
from collections.abc import Callable
from pathlib import Path

from .worker_groups import WorkerSlot

logger = logging.getLogger(__name__)
ALIVE_FILE = Path("/tmp/rqworker-groups.alive")
HEALTHCHECK_CMD = (
    "import os,sys,time; "
    "p='/tmp/rqworker-groups.alive'; "
    "sys.exit(not (os.path.isfile(p) and time.time()-os.stat(p).st_mtime < 15))"
)


def _signal_live(processes: dict[WorkerSlot, subprocess.Popen], sig: int) -> None:
    for process in processes.values():
        if process.poll() is None:
            process.send_signal(sig)


def _wait_all(processes: dict[WorkerSlot, subprocess.Popen], seconds: float) -> bool:
    deadline = time.monotonic() + seconds
    while any(process.poll() is None for process in processes.values()):
        if time.monotonic() >= deadline:
            return False
        time.sleep(0.1)
    return True


def supervise(
    slots: tuple[WorkerSlot, ...],
    launch: Callable[[WorkerSlot], subprocess.Popen],
    probe: Callable[[dict[WorkerSlot, int]], bool],
    *,
    drain_seconds: int,
    startup_seconds: int,
    alive_file: Path = ALIVE_FILE,
) -> int:
    """Run one native worker per slot; fail the container on capacity loss.

    The caller must be PID 1 of the dedicated worker container. RQ horses
    have their own process groups: container exit is the final containment
    boundary if a worker dies before reaping its horse.
    """
    processes: dict[WorkerSlot, subprocess.Popen] = {}
    stopping = False
    probe_stop = threading.Event()
    probe_lock = threading.Lock()
    sample: tuple[float, bool] = (0.0, False)
    status = 0

    def stop(_signum, _frame) -> None:
        nonlocal stopping
        stopping = True

    def run_probe() -> None:
        nonlocal sample
        pids = {slot: process.pid for slot, process in processes.items()}
        while not probe_stop.is_set():
            try:
                ready = probe(pids)
            except Exception as exc:
                # The Redis exception may contain connection configuration.
                logger.warning("Worker registration check failed: %s", type(exc).__name__)
                ready = False
            with probe_lock:
                sample = (time.monotonic(), ready)
            probe_stop.wait(2)

    previous = {sig: signal.signal(sig, stop) for sig in (signal.SIGTERM, signal.SIGINT)}
    try:
        alive_file.unlink(missing_ok=True)
        for slot in slots:
            if stopping:
                break
            processes[slot] = launch(slot)
        if not stopping:
            # A slow Redis probe must never prevent signal handling/draining.
            # All subprocesses are started before this thread exists.
            threading.Thread(target=run_probe, daemon=True).start()
            last_healthy = time.monotonic()
            grace = startup_seconds
            last_written_sample = 0.0
            while not stopping:
                exited = [slot.name for slot, p in processes.items() if p.poll() is not None]
                if exited:
                    logger.error("Reserved RQ capacity lost: %s", ", ".join(exited))
                    status = 1
                    break
                now = time.monotonic()
                with probe_lock:
                    sampled_at, ready = sample
                if ready and now - sampled_at < 10:
                    if sampled_at != last_written_sample:
                        alive_file.touch()
                        last_written_sample = sampled_at
                    last_healthy = sampled_at
                    grace = 15
                else:
                    alive_file.unlink(missing_ok=True)
                    if now - last_healthy >= grace:
                        logger.error("Reserved RQ capacity did not register or lost readiness")
                        status = 1
                        break
                time.sleep(0.2)
    except Exception as exc:
        logger.error("Worker group controller failed: %s", type(exc).__name__)
        status = 1
    finally:
        probe_stop.set()
        try:
            alive_file.unlink(missing_ok=True)
        except OSError:
            status = 1
        _signal_live(processes, signal.SIGTERM)
        if not _wait_all(processes, drain_seconds):
            status = 1
            logger.warning("RQ warm drain expired; requesting native cold shutdown")
            _signal_live(processes, signal.SIGTERM)
            if not _wait_all(processes, 5):
                _signal_live(processes, signal.SIGKILL)
                _wait_all(processes, 2)
        if any(process.poll() != 0 for process in processes.values()):
            status = 1
        for sig, handler in previous.items():
            signal.signal(sig, handler)
    return status
