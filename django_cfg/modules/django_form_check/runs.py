"""One run: send a marked lead as a visitor's browser would, wait for the proof of each way, say the result."""

from __future__ import annotations

import json
import logging
import uuid
from dataclasses import asdict, dataclass, field
from datetime import datetime, timedelta
from typing import Any, Optional, Union
from urllib.parse import urlsplit

import httpx
from django.core.cache import cache
from django.db import router, transaction
from django.utils import timezone
from django.utils.module_loading import import_string

from django_cfg.core import egress

from .__cfg__ import FormCheck
from .marks import HEADER, KNOWN, LEAD, PROBE, Mark, header
from .models import FormCheckProof, FormCheckRun

logger = logging.getLogger("django_cfg.modules.django_form_check")

State, Step, Said = FormCheckRun.State, FormCheckRun.Step, FormCheckProof.State
KEEP = timedelta(days=90)
CLEAN_AFTER = timedelta(days=1)
GRACE = timedelta(hours=2)  # a run may start late before the check itself counts as dead


def forms() -> list[FormCheck]:
    from django_cfg.core.state.registry import get_current_config

    return list(getattr(get_current_config(), "form_checks", None) or [])


def _form(name: str) -> Optional[FormCheck]:
    return next((form for form in forms() if form.name == name), None)


# The answers of the ways, called by the project's own code.

def prove(run: Union[Mark, uuid.UUID, str, None], way: str, detail: str = "") -> None:
    """This way did its work, seen by whoever did it: the mail server's 250, the message id, the receiver's answer. Not a "queued" of our own."""
    _say(run, way, Said.PROVEN, detail)


def fail(run: Union[Mark, uuid.UUID, str, None], way: str, reason: str) -> None:
    """This way will not do it. For a try that is repeated, only after the last one."""
    _say(run, way, Said.FAILED, reason)


def cannot(run: Union[Mark, uuid.UUID, str, None], way: str, reason: str) -> None:
    """This way cannot be checked here and now. Never green."""
    _say(run, way, Said.CANNOT, reason)


def _say(run, way: str, state: str, detail: str) -> None:
    if run is None:  # a visitor's lead: the caller needs no `if`
        return
    run_id = run.id if isinstance(run, Mark) else run
    said = FormCheckProof.objects.filter(run_id=run_id, way=way, state=Said.WAITING).update(state=state, detail=str(detail)[:300], said_at=timezone.now())
    if not said and not FormCheckProof.objects.filter(run_id=run_id, way=way).exists():
        raise ValueError(f"form check: no way {way!r} in this run; name it in FormCheck.ways")
    _settle(run_id)


# The run.

def start(form: FormCheck, transport: Optional[httpx.BaseTransport] = None) -> FormCheckRun:
    """Send one marked lead. Returns at once after the answer; the ways may still be under way."""
    with transaction.atomic(using=router.db_for_write(FormCheckRun)):
        run = FormCheckRun.objects.create(form=form.name)
        FormCheckProof.objects.bulk_create(
            [FormCheckProof(run=run, way=way) for way in form.ways]
            + [FormCheckProof(run=run, way=way, state=Said.CANNOT, detail=why[:300], said_at=run.started_at) for way, why in form.not_proven.items()])
    try:
        problem = _send(form, run, transport)
    except httpx.HTTPError as exc:
        problem = f"no answer: {type(exc).__name__}"
    except Exception as exc:  # noqa: BLE001 - the project's `lead` function; a check that breaks is red, not silent
        logger.warning("form check %s broke", form.name, exc_info=True)  # the alarm is the one of the red result
        problem = f"the check broke: {type(exc).__name__}"
    if problem:
        _end(run.pk, State.RED, problem)
    else:
        FormCheckRun.objects.filter(pk=run.pk).update(step=Step.WAYS)
        _settle(run.pk)
    run.refresh_from_db()
    return run


def _reach(run: FormCheckRun, step: str) -> None:
    FormCheckRun.objects.filter(pk=run.pk).update(step=step)


def _send(form: FormCheck, run: FormCheckRun, transport: Optional[httpx.BaseTransport]) -> str:
    """Why the lead was not taken; empty when it was."""
    options: dict[str, Any] = {"transport": transport} if transport is not None else egress.httpx_kwargs(form.url)
    common = {"User-Agent": "django-cfg form check", **({"Origin": form.origin} if form.origin else {})}
    with httpx.Client(timeout=form.timeout, follow_redirects=False, headers=common, **options) as client:
        if form.origin and urlsplit(form.origin).netloc != urlsplit(form.url).netloc:
            asked = client.options(form.url, headers={"Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type"})
            allowed = asked.headers.get("access-control-allow-origin", "")
            if asked.status_code >= 300 or allowed not in ("*", form.origin.rstrip("/")):
                return f"{asked.status_code}: a browser on {form.origin} may not send this form (CORS)"

        _reach(run, Step.ENDPOINT)
        body = b"{}"
        answer = client.post(form.url, content=body, headers={"Content-Type": "application/json", **header(PROBE, run.pk, form.url, body)})
        if answer.headers.get(HEADER) != KNOWN:
            # No lead is sent: an endpoint that does not know the mark would store a real one.
            return f"{answer.status_code}: the endpoint did not read the mark. Its view does not call mark(), or something before it answered"

        _reach(run, Step.LEAD)
        body = json.dumps(import_string(form.lead)(run), ensure_ascii=False).encode()
        answer = client.post(form.url, content=body, headers={"Content-Type": "application/json", **header(LEAD, run.pk, form.url, body)})
        if not answer.is_success:
            return f"{answer.status_code}: the form refused a lead"
    if not FormCheckRun.objects.filter(pk=run.pk).exclude(received_at=None).exists():
        return f"{answer.status_code}, but the view did not take the mark"
    return ""


def _settle(run_id) -> None:
    """End the run when every way has spoken, or when one was silent for too long."""
    with transaction.atomic(using=router.db_for_write(FormCheckRun)):
        run = FormCheckRun.objects.select_for_update().filter(pk=run_id, state=State.OPEN).first()
        if run is None:
            return
        form = _form(run.form)
        minutes = form.wait_minutes if form else 15
        late = timezone.now() - run.started_at > timedelta(minutes=minutes)
        if run.step != Step.WAYS:
            if late:
                _end(run.pk, State.RED, "the check was cut off")
            return
        waiting = run.proofs.filter(state=Said.WAITING)
        if late:
            waiting.update(state=Said.FAILED, detail=f"no proof after {minutes} minutes: is its worker running?", said_at=timezone.now())
        elif waiting.exists():
            return
        failed = [f"{p.way}: {p.detail}" for p in run.proofs.filter(state=Said.FAILED)]
        unproven = [f"{p.way}: {p.detail}" for p in run.proofs.filter(state=Said.CANNOT)]
        _end(run.pk, State.RED if failed else State.PARTLY if unproven else State.GREEN, "; ".join(failed or unproven))


def _end(run_id, state: str, reason: str) -> None:
    if not FormCheckRun.objects.filter(pk=run_id, state=State.OPEN).update(state=state, reason=reason[:300], ended_at=timezone.now()):
        return
    run = FormCheckRun.objects.get(pk=run_id)
    before = FormCheckRun.objects.filter(form=run.form, started_at__lt=run.started_at).exclude(state=State.OPEN).first()
    was_red = before is not None and before.state == State.RED
    if state == State.RED:
        # One alarm for one breakage, not one for each run.
        logger.log(logging.WARNING if was_red else logging.ERROR, "Form %s does not bring its lead to a person. Step: %s. %s",
                   run.form, run.get_step_display(), run.reason)
    elif was_red:
        logger.warning("Form %s works again (%s)", run.form, state)


# What the schedule and the reader use.

@dataclass(frozen=True)
class Standing:
    """One form in one line, the same shape in every project."""

    form: str
    state: str  # green, not_proven, red, open (never ended yet) or never
    step: str = ""
    reason: str = ""
    last_run_at: Optional[str] = None
    last_green_at: Optional[str] = None
    ways: dict[str, str] = field(default_factory=dict)

    @property
    def exit_code(self) -> int:
        return {"green": 0, "not_proven": 2}.get(self.state, 1)

    def as_dict(self) -> dict[str, Any]:
        return asdict(self)

    def __str__(self) -> str:
        said = {"green": "GREEN", "not_proven": "NOT PROVEN", "red": "RED", "open": "UNDER WAY", "never": "NEVER RUN"}[self.state]
        parts = [said, f"step: {self.step}" if self.state == "red" and self.step else "", self.reason, f"last green: {self.last_green_at or 'never'}"]
        return f"{self.form}: " + " | ".join(part for part in parts if part)


def _iso(moment: Optional[datetime]) -> Optional[str]:
    return moment.isoformat(timespec="seconds") if moment else None


def standing(form: FormCheck) -> Standing:
    """Where this form stands now. No finished run for longer than planned is red: a check that died is the worst case."""
    runs = FormCheckRun.objects.filter(form=form.name)
    last = runs.first()
    if last is None:
        return Standing(form.name, "never", reason="the check has not run yet")
    green = runs.filter(state=State.GREEN).first()
    ended = runs.exclude(state=State.OPEN).first()
    facts = {"last_run_at": _iso(last.started_at), "last_green_at": _iso(green.ended_at) if green else None}
    if timezone.now() - (ended or last).started_at > timedelta(hours=form.every_hours) + GRACE:
        return Standing(form.name, "red", reason=f"no result since {_iso((ended or last).started_at)}: the check itself does not run", **facts)
    if ended is None:
        return Standing(form.name, "open", **facts)
    return Standing(form.name, ended.state, ended.get_step_display(), ended.reason, ways={p.way: p.state for p in ended.proofs.all()}, **facts)


def settle(run: FormCheckRun) -> FormCheckRun:
    _settle(run.pk)
    run.refresh_from_db()
    return run


def _mine(name: str) -> bool:
    """Two schedulers, one check."""
    try:
        return bool(cache.add(f"django_form_check:{name}", 1, timeout=600))
    except Exception:  # noqa: BLE001 - without the cache a second check is better than none
        return True


def tick(transport: Optional[httpx.BaseTransport] = None) -> dict[str, int]:
    """Every five minutes: end what waited too long, start what is due, remove old rows."""
    now, done = timezone.now(), {"ended": 0, "started": 0, "cleaned": 0}
    for run in FormCheckRun.objects.filter(state=State.OPEN):
        done["ended"] += settle(run).state != State.OPEN
    for form in forms():
        last = FormCheckRun.objects.filter(form=form.name).first()
        if (last is None or now - last.started_at >= timedelta(hours=form.every_hours)) and _mine(form.name):
            start(form, transport)
            done["started"] += 1
        old = list(FormCheckRun.objects.filter(form=form.name, cleaned_at=None, started_at__lt=now - CLEAN_AFTER).exclude(state=State.OPEN).values_list("pk", flat=True))
        if old and form.clean:
            import_string(form.clean)(old)
        done["cleaned"] += FormCheckRun.objects.filter(pk__in=old).update(cleaned_at=now)
    FormCheckRun.objects.exclude(cleaned_at=None).filter(started_at__lt=now - KEEP).delete()
    return done
