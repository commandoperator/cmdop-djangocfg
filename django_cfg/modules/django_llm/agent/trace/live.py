"""What a tool says about its call while it runs: where it goes, and whether it got there.

    async def web_open(ctx, page: str) -> str:
        host = checked(page)                                   # first the tool's own checks: an address that a model made up is never shown
        report_place(StepPlace(kind="site", name=host))        # "Reading example.com…"
        found = await get(page)
        report_place(StepPlace(kind="site", name=found.host), opened=found.ok)   # "Read example.com", or "Not read: example.com"

Without a trace it does nothing, so a tool need not know whether there is one. It works in a sync tool too: its thread has the context.
"""

from __future__ import annotations

import contextvars
import logging
from collections.abc import Iterator
from contextlib import contextmanager
from typing import TYPE_CHECKING

from django_cfg.modules.django_llm.agent.trace.place import StepPlace

if TYPE_CHECKING:
    from django_cfg.modules.django_llm.agent.trace.recorder import Recorder

log = logging.getLogger(__name__)


class LiveStep:
    """The step of a running call. `opened` is None until the tool says how it went."""

    def __init__(self, recorder: Recorder, step_id: str | None) -> None:
        self._recorder = recorder
        self._step_id = step_id
        self.opened: bool | None = None

    def report(self, place: StepPlace | None, *, opened: bool | None = None) -> None:
        if opened is not None:
            self.opened = opened
        try:
            self._recorder.at(self._step_id, place)
        except Exception:  # noqa: BLE001 - the trace must not break a tool
            log.exception("trace: could not record a place")


_running: contextvars.ContextVar[LiveStep | None] = contextvars.ContextVar("django_cfg_running_tool_step", default=None)


@contextmanager
def running(step: LiveStep) -> Iterator[LiveStep]:
    """For the trace itself: `step` is the one that the tool called inside speaks of."""
    token = _running.set(step)
    try:
        yield step
    finally:
        _running.reset(token)


def report_place(place: StepPlace | None, *, opened: bool | None = None) -> None:
    """Where the running tool goes. Call it after the tool's checks and before the request; again when the end is known: the place that
    answered, and `opened=False` when nothing came (the step then says `not_opened`, whatever the cause). None keeps the place."""
    step = _running.get()
    if step is not None:
        step.report(place, opened=opened)


__all__ = ["LiveStep", "report_place", "running"]
