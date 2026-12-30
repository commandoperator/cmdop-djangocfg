"""`ChatService`: sessions, the daily cap, a turn's history and its stream, over the host's concrete models.

    service = ChatService(Thread, ChatPolicy(messages_per_day=200))
    opened = service.begin(user, thread, text, client_id, turn_context)      # may refuse; nothing streamed yet
    return StreamingHttpResponse(service.frames(opened), content_type="text/event-stream", headers=SSE_HEADERS)

`begin` is sync (ORM) and raises `ServiceUnavailable`, `Forbidden`, `RateLimited`, `InvalidContext`, `InvalidTurn`, `Busy`, `NotFound`. `frames` is an async
iterator of SSE strings: `run` first, the answer stored (flushed while streaming, closed once, shielded) before the
`done`/`error` frame leaves. A resend of a `client_id` whose answer is still running (`TurnKind.LIVE`) is streamed from storage instead
(`attach`), as is a second reader of any answer. `cancel` asks a running answer to stop, from any worker. A kind that sets `detach`
keeps its run going when the reader leaves; otherwise a disconnect cancels it, and either way the tokens spent are booked.
Tests replace `model_factory` (a scripted model; test-only, a production set logs a warning) and `pricer`.
"""

from __future__ import annotations

import functools
import logging
import math
import sys
import uuid
from collections.abc import AsyncIterator, Callable, Mapping
from contextlib import aclosing
from dataclasses import dataclass, field, replace
from datetime import datetime, time, timedelta, timezone as dt_timezone
from itertools import zip_longest
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from django_cfg.models.django.chat import ChatProviderConfig

from django.db import transaction
from django.utils import timezone
from pydantic import BaseModel, ValidationError
from pydantic_ai.models import Model

from django_cfg.modules.django_llm import money
from django_cfg.modules.django_llm.agent.bus.events import RunEvent, TextDeltaEvent, encode_sse
from django_cfg.modules.django_llm.agent.chat import answering, contract, kind as kinds, profile
from django_cfg.modules.django_llm.agent.chat.actor import as_actor, hook_actor, supports_visitors
from django_cfg.modules.django_llm.agent.chat.admission import MonetaryPolicy, SpendDenied, SpendTicket
from django_cfg.modules.django_llm.agent.chat.answer_language import own_words
from django_cfg.modules.django_llm.agent.chat.cancel import CacheCancelSignal, CancelSignal
from django_cfg.modules.django_llm.agent.chat import turn as rules
from django_cfg.modules.django_llm.agent.chat.errors import Forbidden, InvalidContext, InvalidKind, InvalidTurn, NotFound, QuotaExceeded, RateLimited, ServiceUnavailable, SignInRequired
from django_cfg.modules.django_llm.agent.chat.history import fit_history
from django_cfg.modules.django_llm.agent.chat.kind import ChatKind, KindScope
from django_cfg.modules.django_llm.agent.chat.person import facts_of
from django_cfg.modules.django_llm.agent.chat.right_now import VISITS_OF, moment_of
from django_cfg.modules.django_llm.agent.chat.pulse import Pulse
from django_cfg.modules.django_llm.agent.chat.request import card_notes
from django_cfg.modules.django_llm.agent.chat.runner import build_model, kind_source, replay_events
from django_cfg.modules.django_llm.agent.chat.store import DjangoTurnStore
from django_cfg.modules.django_llm.agent.chat.tail import Cursor, Tailer, follow
from django_cfg.modules.django_llm.agent.runtime.cost import Pricer, PriceRow, PriceTable, price_reported, price_run
from django_cfg.modules.django_llm.agent.runtime.driver import DriverConfig, RunDriver, RunHooks, RunLock, RunOutcome, RunState
from django_cfg.modules.django_llm.agent.runtime.detach import detached
from django_cfg.modules.django_llm.agent.runtime.streaming import StreamRunResult
from django_cfg.modules.django_llm.agent.runtime.tally import UsageTally
from django_cfg.modules.django_llm.agent.trace import MessageJsonSink, Recorder, TraceSink
from django_cfg.modules.django_llm.agent.web.stored import called_in, mark, marked, read_a_page
from django_cfg.modules.django_llm.catalog.prices import PRICES
from django_cfg.modules.django_llm.catalog.tasks import task_policy
from django_cfg.modules.django_llm.core.errors import LLMBudgetError, LLMPurposeBudgetSpent
from django_cfg.modules.django_llm.governance import check_paused, default_purpose


log = logging.getLogger(__name__)

#: The LLM purpose of chat turns, their titles and attachment reads, unless the host set one (`llm_purpose`).
CHAT_PURPOSE = "chat"
#: The LLM purpose of a visitor's turns on a public mount (`ChatConfig.audience="public"`): pause it alone with
#: `paused_purposes=["chat.anonymous"]`; pausing "chat" stops both (prefix match on dots).
VISITOR_PURPOSE = "chat.anonymous"


def turn_purpose(thread) -> str:
    """`VISITOR_PURPOSE` for a visitor's thread, else `CHAT_PURPOSE`. A claimed thread is the user's: back to "chat"."""
    return VISITOR_PURPOSE if getattr(thread, "visitor", "") else CHAT_PURPOSE


async def under_purpose(source: AsyncIterator[Any], name: str) -> AsyncIterator[Any]:
    """`source`, each step run under `default_purpose(name)` (a host scope still wins).

    The scope is opened and closed inside one step, never held across a `yield`: the driver pulls every step in a task
    of its own, so a scope held across steps would be reset from another context. Everything a step starts (model
    requests, tools, their threads and tasks, retrieval embeddings) copies the scope at that moment.
    """
    iterator = source.__aiter__()
    try:
        while True:
            with default_purpose(name):
                try:
                    item = await iterator.__anext__()
                except StopAsyncIteration:
                    return
            yield item
    finally:
        close = getattr(iterator, "aclose", None)
        if close is not None:
            await close()

#: The newest messages of a person in which an address is looked for.
WEB_WORDS_OF = 200

#: Appended to an answer that did not finish when it is replayed to the model, so a cut-off text is not read as a complete one.
INTERRUPTED_NOTE = "[interrupted: this answer was cut off before it was finished]"

#: The window of `ChatPolicy.send_rate`.
#: Model runs one message may get, the first included.
MAX_ATTEMPTS = 3
SEND_RATE_WINDOW_S = 60

#: `(actor, thread, now) -> None`; raises `RateLimited` / `QuotaExceeded` to refuse. `thread` is None only for a check made without one.
QuotaCheck = Callable[[Any, Any, datetime], None]
#: `(actor, thread, now) -> None`; raises `Forbidden` (or any chat error), or returns False, to refuse.
Admit = Callable[[Any, Any, datetime], "bool | None"]
#: `(service, actor, thread_id) -> thread | None`: the tenancy rule. None reads as "no such chat" (404), for a stranger and a missing one alike.
ResolveThread = Callable[["ChatService", Any, uuid.UUID], Any]
#: `(stored answer row, RunOutcome) -> None`, after the answer is stored; an exception is logged and swallowed.
OnAnswer = Callable[[Any, RunOutcome], None]
#: `(answer row, part index, part dict incl. its `ack`) -> None`, after a browser reported a `ui_payload`; an exception is logged and swallowed.
OnUiPayloadAccepted = Callable[[Any, int, dict], None]


def parse_chain(raw: str | tuple[str, ...] | list[str] | None) -> tuple[str, ...] | None:
    """A model chain from an env string (`"a/b, c/d"`) or a sequence; empty means "not set"."""
    if raw is None:
        return None
    items = raw.split(",") if isinstance(raw, str) else raw
    chain = tuple(i.strip() for i in items if i and i.strip())
    return chain or None


def chain_of(chat_kind: ChatKind, policy: "ChatPolicy") -> tuple[str, ...]:
    """The models that answer: the policy's, else the kind's. A paid chat asks no fallback, so of a task it takes the first model alone."""
    named = parse_chain(policy.models)
    return named or (chat_kind.chain[:1] if chat_kind.task and policy.spend is not None else chat_kind.chain)


@dataclass(frozen=True)
class ChatPolicy:
    """The host's numbers. Everything has a default; none is product-specific."""

    messages_per_day: int | None = 200  # user messages per user per UTC day over all threads; None = no cap
    max_text_chars: int = 4000
    stale_run_seconds: float = 150.0  # a `running` row older than this is dead (keep above every kind's timeout_s)
    ping_s: float = 15.0
    tail_poll_s: float = 0.5  # how often a stream that follows a running answer from storage (`attach`) looks at its row
    models: str | tuple[str, ...] | None = None  # overrides every kind's chain (ops switch; an env string "a/b, c/d" is parsed); None = each kind's own. A kind with a `task` keeps its data rules
    price_timeout_s: float = 3.0
    admit: Admit | None = None  # who may write here (a plan, a role, a banned account): `(actor, thread, now)`, asked on every send, a retry too, before the caps and before a file is taken; raise `Forbidden(...)` or return False for 403 `forbidden`. How often is `check_quota`'s business
    check_quota: QuotaCheck | None = None  # replaces the built-in daily message cap (`messages_per_day` is then ignored)
    available: Callable[[], bool] | None = None  # THE kill switch: False = a spent budget or an ops switch; a send is refused with `ServiceUnavailable` (503) before anything is read or stored. A host has no second gate beside it
    send_rate: int | None = None  # THE burst cap: user messages per user per rolling minute over all threads; over it a send is refused 429 `rate_limited` with `Retry-After`; None = no cap. Checked after `available`, before the daily cap / `check_quota`; a host needs no DRF throttle beside it
    fallback_prices: Mapping[str, PriceRow] | None = None  # {slug: {input, output}} USD per Mtok for a run the registry cannot price
    default_price: PriceRow | None = None  # the row for a slug in no table: set it to the dearest you know so a run is never free
    title_models: str | tuple[str, ...] | None = None  # cheap model chain that writes the title after the first answer; None = no LLM titles
    provider: "ChatProviderConfig | None" = field(default=None, repr=False)  # explicit inference connection; None keeps global resolution
    spend: MonetaryPolicy | None = field(default=None, repr=False)  # durable finite allocation; None retains legacy token-only behavior
    visitor_spend: MonetaryPolicy | None = field(default=None, repr=False)  # visitors' own allocation (public mount with `spend`); None = visitors are refused when `spend` is set
    visitor_status: Callable[[Any, datetime], str | None] | None = None  # read-only twin of the visitor caps in `check_quota`: why this visitor's next send would be `sign_in_required` (the detail), or None. Must not count anything; `GET visitor/` asks it when the widget opens

    def __post_init__(self) -> None:
        if self.visitor_spend is not None:
            if not isinstance(self.visitor_spend, MonetaryPolicy):
                raise TypeError("visitor_spend must be MonetaryPolicy or None")
            if self.spend is None:
                raise ValueError("visitor_spend needs spend: the users' allocation and the provider come from it.")
            if self.visitor_spend.config.allocation_id == self.spend.config.allocation_id:
                raise ValueError("visitor_spend must use its own allocation.")
        if self.spend is not None:
            if not isinstance(self.spend, MonetaryPolicy):
                raise TypeError("spend must be MonetaryPolicy or None")
            if self.provider is None:
                raise ValueError("Monetary admission requires an explicit chat provider.")
            if parse_chain(self.title_models):
                raise ValueError("Monetary admission does not cover LLM titles.")
        if self.provider is not None:
            from django_cfg.models.django.chat import ChatProviderConfig

            if not isinstance(self.provider, ChatProviderConfig):
                raise TypeError("provider must be ChatProviderConfig or None")

    def price_table(self) -> PriceTable | None:
        """The prices of a chat behind a forwarder (`provider.base_url`), which looks none up. None for every other one. A kind with a
        `task` brings its own: `ChatService.prices_of`."""
        if self.provider is None or not self.provider.base_url:
            return None
        return PriceTable(self.fallback_prices, self.default_price)


@dataclass(frozen=True)
class Opened:
    thread: Any
    kind: ChatKind
    turn: rules.Turn
    deps: Any
    history: list[dict]
    store: DjangoTurnStore
    attachments: tuple = ()  # the rows bound to this turn's user message (empty without files)
    dispatch_policy: ChatPolicy | None = field(default=None, repr=False)  # immutable admission snapshot, including the explicit connection
    spend_ticket: SpendTicket | None = None
    page: dict | None = None  # the page the user has open (`chat.page`), this turn only; never stored
    client: Any = None  # the kind's validated `_client` (`chat.page.take_client`), this turn only; never stored
    person: dict | None = None  # facts about the user for the prompt (`chat.person`), this turn only; never stored
    learner: Any = None  # the tool that puts this user's profile right (`chat.profile`); None for a visitor or a kind without it
    web: Any = None  # what the thread allows of the web tools (`agent.web.policy.WebTurn`); None for a kind without `web=True`
    steps: bool = False  # the client asked for the steps (`?steps=1`); a view sets it with `dataclasses.replace(opened, steps=True)`
    moment: Any = None  # the clock of this turn (`chat.right_now.Moment`); a view adds the request's time zone and country (`moment.with_request`); never stored


def day_start(now: datetime) -> datetime:
    return datetime.combine(now.astimezone(dt_timezone.utc).date(), time.min, tzinfo=dt_timezone.utc)


def stored_context(chat_kind: ChatKind, context: BaseModel) -> dict:
    """What a thread keeps of a validated context: all of it but the kind's transient keys."""
    dumped = context.model_dump(mode="json")
    return {k: v for k, v in dumped.items() if k not in chat_kind.transient_context}


def parse_context(chat_kind: ChatKind, raw: dict) -> BaseModel:
    """The kind's context schema applied to a client-sent dict."""
    try:
        return chat_kind.context_schema.model_validate(raw)
    except ValidationError as err:
        raise InvalidContext([{"field": ".".join(str(p) for p in e["loc"]), "code": e["type"]} for e in err.errors()]) from err


def owners_thread(service: "ChatService", actor, thread_id: uuid.UUID):
    """Default `resolve_thread`: the actor's own thread (`for_actor`), or None."""
    return service.thread_model.objects.for_actor(actor).filter(pk=thread_id).first()


def _no_scope(actor: Any) -> dict:
    return {}


def _made_with(scope: dict) -> dict:
    """What a new thread gets: of several values the first."""
    return {name: value[0] if isinstance(value, tuple) else value for name, value in scope.items()}


def _asked_for(scope: dict) -> dict:
    return {f"{name}__in" if isinstance(value, tuple) else name: value for name, value in scope.items()}


def _is_within(thread: Any, scope: dict) -> bool:
    return all(getattr(thread, name) in (value if isinstance(value, tuple) else (value,)) for name, value in scope.items())


class ChatService:
    def __init_subclass__(cls, **kwargs: Any) -> None:
        super().__init_subclass__(**kwargs)
        contract.check_subclass(cls, ChatService)  # an override that drops a parameter of the base fails here, not on the first send

    def __init__(
        self,
        thread_model: Any,
        policy: ChatPolicy | None = None,
        *,
        model_factory: Callable[[ChatKind], Model] | None = None,
        pricer: Pricer | None = None,
        lock: RunLock | None = None,
        resolve_thread: ResolveThread | None = None,
        thread_scope: Callable[[Any], dict | None] | None = None,
        on_answer: OnAnswer | None = None,
        title_job: Callable[..., None] | None = None,
        on_ui_payload_accepted: OnUiPayloadAccepted | None = None,
        trace_sink: Callable[[Any, Any], TraceSink] | None = None,
        cancel_signal: CancelSignal | None = None,
    ):
        """`policy` may be a `ChatPolicy` or a zero-argument callable returning one, read on every use (rates from settings,
        swapped in tests). `resolve_thread(service, actor, id)` is the tenancy rule (default: the owner's thread). `thread_scope(actor)`
        narrows it to one part of the host, for one person who works in several: the columns and values (`{"project_id": 7}`) that a new thread
        gets and that listing, opening and claiming ask for. It receives what `actor_of(request)` returned. None: nothing is found or made. A tuple
        (`{"site": ("north", "")}`): a new thread gets the first value, any of them is found. `on_answer`
        runs after each stored answer; `title_job(thread_model, thread_id, models)` runs the LLM title off the request (default:
        a daemon thread; a host may enqueue a job instead); with an explicit `ChatPolicy.provider` it also gets `provider=` and `prices=`. `on_ui_payload_accepted(answer, index, part)` runs after `ack_part`
        stored a browser's verdict on a part (`{"applied": bool, "reason": str}` under `part["ack"]`). `trace_sink(store, message_id)`
        returns where a kind's trace goes (default: `MessageJsonSink`, the message row's `trace` column). `cancel_signal` carries a cancel
        request to the worker that streams the answer (default: a flag on Django's cache, so workers must share one)."""
        self.thread_model = thread_model
        self.message_model = thread_model.messages.rel.related_model
        self._policy = policy or ChatPolicy()
        self._model_factory: Callable[[ChatKind], Model] | None = None
        self.model_factory = model_factory  # through the setter: a warning outside tests
        self.pricer = pricer
        self.lock = lock
        self.resolve_thread = resolve_thread or owners_thread
        self.thread_scope = thread_scope or _no_scope
        self.on_answer = on_answer
        self.title_job = title_job
        self.on_ui_payload_accepted = on_ui_payload_accepted
        self.trace_sink = trace_sink
        self.cancel_signal: CancelSignal = cancel_signal or CacheCancelSignal()
        self.pulse = Pulse()
        self._attachment_store: Any = False

    @property
    def model_factory(self) -> Callable[[ChatKind], Model] | None:
        """A TEST hook: it replaces the kind's model chain, so the fallbacks and the error classification never run. Production sets
        `ChatKind.task`, `ChatKind.models` or `ChatPolicy.models`; a factory set outside a test run is logged as a warning."""
        return self._model_factory

    @model_factory.setter
    def model_factory(self, value: Callable[[ChatKind], Model] | None) -> None:
        if value is not None and "pytest" not in sys.modules:
            log.warning("chat: ChatService.model_factory is a test hook and bypasses the kind's model chain (no fallback, no error classification); set ChatKind.models or ChatPolicy.models instead")
        self._model_factory = value

    @property
    def attachment_model(self) -> Any:
        """The host's concrete attachment table (`Message.attachments`), or None when the host declared none."""
        descriptor = getattr(self.message_model, "attachments", None)
        return descriptor.rel.related_model if descriptor is not None and hasattr(descriptor, "rel") else None

    @property
    def attachment_store(self) -> Any:
        """`AttachmentStore` over `attachment_model`, or None."""
        if self._attachment_store is False:
            model = self.attachment_model
            if model is None:
                self._attachment_store = None
            else:
                from django_cfg.modules.django_llm.agent.chat.attachments.store import AttachmentStore

                self._attachment_store = AttachmentStore(model)
        return self._attachment_store

    @property
    def policy(self) -> ChatPolicy:
        return self._policy() if callable(self._policy) else self._policy

    def visitor_access(self, actor: Any, now: datetime) -> str | None:
        """Why a visitor's next send would be refused with `sign_in_required` (`"visitor_budget"`, a cap's detail), or None.
        Read-only and advisory: nothing is counted or reserved, and the send-time check stays the authority."""
        policy = self.policy
        if policy.visitor_spend is not None and policy.visitor_spend.spent(now):
            return "visitor_budget"
        if policy.visitor_status is not None:
            return policy.visitor_status(actor, now)
        return None

    @policy.setter
    def policy(self, value: ChatPolicy | Callable[[], ChatPolicy]) -> None:
        self._policy = value

    # ── sessions ────────────────────────────────────────────────────────────────

    def create(self, owner, kind_name: str, *, title: str = "", context: dict | None = None, fields: dict | None = None):
        """A new empty thread of `owner` (a user or a `ChatActor`). `fields` are extra columns of the host's model (project, link ...),
        set as given. A visitor's thread needs a table that `supports_visitors`; an actor that is nobody gets `NotFound`."""
        actor = as_actor(owner)
        try:
            chat_kind = kinds.get(kind_name)
        except kinds.UnknownKind as err:
            raise InvalidKind(kind_name) from err
        if actor is None:  # a host-defined actor: the owner column as given (None with `fields=` for a host's own tenancy)
            who = {"owner": owner}
        elif actor.is_user:
            who = {"owner": actor.user}
        elif actor.is_visitor and supports_visitors(self.thread_model):
            who = {"owner": None, "visitor": actor.visitor}
        else:
            raise NotFound("thread")
        within = self.thread_scope(owner)
        if within is None:
            raise NotFound("thread")
        return self.thread_model.objects.create(
            **{**(fields or {}), **_made_with(within), **who, "kind": chat_kind.name, "title": title[:200], "context": stored_context(chat_kind, parse_context(chat_kind, context or {}))}
        )

    def get(self, owner, thread_id: uuid.UUID):
        """The actor's thread (`resolve_thread`; by default the owner's). A stranger's thread and a missing one raise the same `NotFound`."""
        within = self.thread_scope(owner)
        found = None if within is None else self.resolve_thread(self, hook_actor(owner), thread_id)
        if found is None or not _is_within(found, within):
            raise NotFound(str(thread_id))
        return found

    def list_for(self, owner, *, kind: str | None = None, limit: int = 50, nonempty: bool = False, only_with_messages: bool = False) -> list:
        """The owner's threads, newest first. `nonempty` (alias `only_with_messages`) leaves out empty "new chat" rows and
        orders by last activity; it reads `message_count` / `last_message_at` from the thread row, with no join over messages."""
        within = self.thread_scope(owner)
        threads = self.thread_model.objects.none() if within is None else self.thread_model.objects.for_actor(owner).filter(**_asked_for(within))
        if nonempty or only_with_messages:
            qs = threads.nonempty()
            if kind:
                qs = qs.of_kind(kind)
            return list(qs.order_by("-updated_at", "-created_at")[:limit])
        qs = threads.with_activity()
        if kind:
            qs = qs.of_kind(kind)
        return list(qs.newest_first()[:limit])

    def claim(self, user, visitor, thread_id: uuid.UUID):
        """Move a visitor's thread to the signed-in `user` (owner decision 6): the thread `visitor` owns, and only that one, in one
        UPDATE (no copy, no merge); it then sorts first in the user's list. A stranger's, a missing, an already claimed thread or an
        actor that is not a visitor raise the same `NotFound`. The caller revokes the visitor token afterwards."""
        owner, guest = as_actor(user), as_actor(visitor)
        if owner is None or not owner.is_user or guest is None or not guest.is_visitor or not supports_visitors(self.thread_model):
            raise NotFound(str(thread_id))
        within = self.thread_scope(user)
        if within is None:
            raise NotFound(str(thread_id))
        now = timezone.now()
        stamp = {"claimed_at": now} if any(f.name == "claimed_at" for f in self.thread_model._meta.get_fields()) else {}
        with transaction.atomic():
            moved = self.thread_model.objects.filter(pk=thread_id, owner__isnull=True, visitor=guest.visitor, **_asked_for(within)).update(
                owner=owner.user, visitor="", updated_at=now, **stamp
            )
        if moved != 1:
            raise NotFound(str(thread_id))
        return self.thread_model.objects.get(pk=thread_id)

    def remember(self, thread, context: BaseModel) -> None:
        """Keep the validated context on the thread: the latest of what every turn said. Only a changed one is written."""
        stored = stored_context(kinds.get(thread.kind), context)
        if stored != thread.context:
            self.thread_model.objects.filter(pk=thread.pk).update(context=stored)
            thread.context = stored

    # ── reads ───────────────────────────────────────────────────────────────────

    def history_for_model(self, thread, chat_kind: ChatKind, *, before_seq: int) -> list[dict]:
        """The window as `[{role, content, tool_calls?}]`, oldest first: the shape `convert_history` takes.

        Tool calls are replayed only for the latest `limits.replay_tool_calls_of` answers; older ones are text. An answer that did not
        finish (`cancelled`, `error`) keeps what it said, marked with `INTERRUPTED_NOTE`, and replays no tool calls. Over
        `history_chars` the oldest go first (`fit_history`).
        """
        rows = self.message_model.objects.window(thread, chat_kind.history_window, before_seq=before_seq)
        keep = chat_kind.limits.replay_tool_calls_of
        answers = [m for m in rows if m.role == rules.Role.ASSISTANT]
        replay = {m.pk for m in (answers[-keep:] if keep else [])}
        out: list[dict] = []
        files = self._attachments_of([m.pk for m in rows if m.role == rules.Role.USER]) if chat_kind.attachments is not None else {}
        for m, following in zip_longest(rows, rows[1:]):
            if m.role == rules.Role.ASSISTANT and m.status != rules.Status.DONE and following is not None and following.role == rules.Role.ASSISTANT:
                continue  # an attempt that failed and was made again: the model reads one answer to one question
            if m.role == rules.Role.USER and not m.text and m.pk not in files:
                continue  # a hidden feedback turn has no words: nothing to replay (providers refuse an empty user message)
            interrupted = m.role == rules.Role.ASSISTANT and m.status != rules.Status.DONE
            item: dict = {"role": m.role, "content": f"{m.text}\n\n{INTERRUPTED_NOTE}" if interrupted else m.text}
            if m.role == rules.Role.ASSISTANT and (note := card_notes(m.parts)):
                item["content"] = f"{item['content']}\n\n{note}".strip()
            if m.pk in files:
                item["attachments"] = files[m.pk]
            if m.pk in replay and not interrupted:
                calls = [c for c in (m.tool_calls or []) if isinstance(c, dict) and c.get("output") is not None]
                if calls:
                    item["tool_calls"] = calls
            if m.role == rules.Role.ASSISTANT and read_a_page(m.tool_calls):
                item["read_a_page"] = True  # for the answer that follows; not for the model
            if m.role == rules.Role.ASSISTANT and marked(m.tool_calls, "ours"):
                item["beside_the_web"] = True  # the same
            out.append(item)
        return fit_history(out, chat_kind.history_chars)

    def _attachments_of(self, message_ids: list) -> dict:
        """`{message id: [attachment rows]}` for the given user messages: one query."""
        model = self.attachment_model
        if model is None or not message_ids:
            return {}
        grouped: dict = {}
        for row in model.objects.filter(message_id__in=message_ids).exclude(status="staged").order_by("created_at"):
            grouped.setdefault(row.message_id, []).append(row)
        return grouped

    def page(self, thread, *, limit: int = 50, before_seq: int | None = None) -> list:
        """The transcript for a surface: the newest `limit` messages (older than `before_seq` when paging back), oldest first."""
        qs = self.message_model.objects.in_thread(thread)
        if before_seq is not None:
            qs = qs.filter(seq__lt=before_seq)
        found = list(qs.order_by("-seq")[:limit])[::-1]
        for m in found:
            if m.status == rules.Status.RUNNING and self.pulse.stopped(m.pk) and self._close_dead(self.message_model.objects.filter(pk=m.pk)):
                m.status, m.error_code = rules.Status.ERROR.value, rules.ErrorCode.FAILED.value
        if self.attachment_model is not None:
            grouped = self._attachments_of([m.pk for m in found if m.role == rules.Role.USER])
            for m in found:
                m.attached = grouped.get(m.pk, [])  # read by `MessageSerializer.attachments`; no query per message
        return found

    def ack_part(self, thread, message_id: uuid.UUID, index: int, *, applied: bool, reason: str = "") -> dict:
        """Store the browser's verdict on part `index` of an answer of `thread` as `part["ack"]` (the latest report wins), then run the
        host's `on_ui_payload_accepted`. Raises `NotFound` for no such answer of this thread or no such part."""
        with transaction.atomic():
            row = self.message_model.objects.in_thread(thread).select_for_update().filter(pk=message_id, role=rules.Role.ASSISTANT).first()
            parts = list(row.parts or []) if row is not None else []
            if row is None or not 0 <= index < len(parts) or not isinstance(parts[index], dict):
                raise NotFound(f"{message_id}/parts/{index}")
            parts[index] = {**parts[index], "ack": {"applied": bool(applied), "reason": reason[:200]}}
            self.message_model.objects.filter(pk=row.pk).update(parts=parts)
            row.parts = parts
        if self.on_ui_payload_accepted is not None:
            try:
                self.on_ui_payload_accepted(row, index, parts[index])
            except Exception:  # noqa: BLE001 - a hook must not lose the stored verdict
                log.exception("chat: on_ui_payload_accepted failed for message %s", message_id)
        return parts[index]

    # ── cap and reaper ──────────────────────────────────────────────────────────

    def sent_today(self, user, now: datetime) -> int:
        return self.message_model.objects.sent_by(user, day_start(now)).count()

    def check_quota(self, user, now: datetime, thread=None) -> None:
        """THE quota: the per-minute `send_rate`, then the daily cap or the host's `check_quota` (which replaces the daily cap only).
        `user` is a user or a `ChatActor`; the host's `check_quota` gets the user for a user actor and the actor for a visitor."""
        actor = as_actor(user)
        if actor is not None and actor.kind == "nobody":
            raise NotFound("thread")
        counted = user if actor is None else actor
        policy = self.policy
        if policy.send_rate is not None:
            recent = self.message_model.objects.sent_by(counted, now - timedelta(seconds=SEND_RATE_WINDOW_S))
            if recent.count() >= policy.send_rate:
                oldest = recent.order_by("created_at").values_list("created_at", flat=True).first()
                wait = SEND_RATE_WINDOW_S - (now - oldest).total_seconds() if oldest is not None else SEND_RATE_WINDOW_S
                raise QuotaExceeded("send_rate", retry_after=max(1, math.ceil(wait)))
        if policy.check_quota is not None:
            policy.check_quota(hook_actor(user), thread, now)
            return
        cap = policy.messages_per_day
        if cap is not None and self.sent_today(counted, now) >= cap:
            raise RateLimited(actor.label if actor is not None else str(getattr(user, "pk", "")))

    def _check_attempts(self, thread, client_id) -> None:
        """A resend of a finished answer is free: it is read from storage. A resend of a cut or failed one runs the model again and
        counts in no quota, so one message gets `MAX_ATTEMPTS` runs; else cancel and resend would be a chat without a limit."""
        messages = self.message_model.objects.in_thread(thread)
        asked = messages.filter(role=rules.Role.USER, client_id=client_id).values_list("seq", flat=True).first()
        answers = list(messages.filter(role=rules.Role.ASSISTANT, seq__gt=asked).order_by("seq").values_list("status", flat=True)[:MAX_ATTEMPTS + 1])
        if len(answers) >= MAX_ATTEMPTS and answers[-1] not in (rules.Status.DONE, rules.Status.RUNNING):
            raise RateLimited("attempts")

    def ensure_available(self, purpose: str = CHAT_PURPOSE) -> None:
        """Raise `ServiceUnavailable` while the policy's `available` says no, or while the LLM purpose of chat turns is
        paused (`DjangoConfig.llm.paused_purposes`: the host's `llm_purpose` scope, else `purpose`: "chat", or
        "chat.anonymous" for a visitor's thread), or its daily budget is spent. Cheap; call it before reading or storing anything."""
        gate = self.policy.available
        if gate is not None and not gate():
            raise ServiceUnavailable()
        try:
            check_paused(default=purpose)
        except LLMPurposeBudgetSpent as err:
            now = timezone.now()
            raise ServiceUnavailable(retry_after=int((day_start(now) + timedelta(days=1) - now).total_seconds()) + 1) from err
        except LLMBudgetError as err:  # paused, or a budget whose ledger cannot be read
            raise ServiceUnavailable() from err

    def can_answer(self, kind: str, *, visitor: bool = False) -> bool:
        """For the line that a chat shows when it is opened (see `answering`). Closes nothing."""
        try:
            self.ensure_available(VISITOR_PURPOSE if visitor else CHAT_PURPOSE)
        except ServiceUnavailable:
            return False
        try:
            self._check_approved(kinds.get(kind), self.policy)
        except ServiceUnavailable:
            return False
        except (kinds.UnknownKind, ValueError):
            pass  # the send says what is wrong
        allocation = self.policy.visitor_spend if visitor and self.policy.visitor_spend is not None else self.policy.spend
        try:
            if allocation is not None and allocation.spent(timezone.now()):
                return False
        except Exception:  # noqa: BLE001 - the send stays the authority; a line must not say more than is known
            log.warning("chat: the allocation could not be read", exc_info=True)
        return not answering.cannot(kind, visitor)

    def reap_stale(self, now: datetime | None = None) -> int:
        """Close every answer left `running` past the window, in all threads (a periodic job; `begin` also reaps its own thread)."""
        cutoff = (now or timezone.now()) - timedelta(seconds=self.policy.stale_run_seconds)
        old = (
            self.message_model.objects.running()
            .filter(created_at__lt=cutoff)
            .update(status=rules.Status.ERROR, error_code=rules.ErrorCode.FAILED)
        )
        return old + self._close_dead(self.message_model.objects.all())

    def _answered_again(self, store: DjangoTurnStore, message_id: uuid.UUID) -> bool:
        """Was this answer closed before its run ended, and the same question given to a new run since?"""
        row = store.progress(message_id)
        if row is None or row.status is rules.Status.RUNNING:
            return False
        following = self.message_model.objects.in_thread(store.thread).filter(seq__gt=row.seq).order_by("seq").values_list("role", flat=True).first()
        return following == rules.Role.ASSISTANT

    def _close_dead(self, messages) -> int:
        """Close the running answers among `messages` whose process has stopped giving signs of life (`pulse`)."""
        dead = [pk for pk in messages.running().values_list("pk", flat=True) if self.pulse.stopped(pk)]
        if not dead:
            return 0
        log.warning("chat: %d answer(s) lost their process and are closed", len(dead))
        return self.message_model.objects.running().filter(pk__in=dead).update(status=rules.Status.ERROR, error_code=rules.ErrorCode.FAILED)

    # ── a turn ──────────────────────────────────────────────────────────────────

    def model_for(self, chat_kind: ChatKind) -> Model:
        policy = self.policy
        if policy.spend is not None:
            # Opted-in inference is available only through a claimed Opened and
            # its bounded canonical builder, never a raw model handle.
            raise ServiceUnavailable()
        if self.model_factory is not None:
            return self.model_factory(chat_kind)
        return build_model(chain_of(chat_kind, policy), provider=policy.provider, purpose=CHAT_PURPOSE, prices=self.prices_of(chat_kind), task=chat_kind.task)

    def _check_approved(self, chat_kind: ChatKind, policy: ChatPolicy) -> None:
        """A budget is approved for one model at one price. When the task has another, nobody is asked: the chat pauses and the admins are told."""
        if policy.spend is None or not chat_kind.task or parse_chain(policy.models):
            return  # a chain that the policy names is held to the approved model by `validate_paid_kind`
        why = policy.spend.not_approved(chat_kind.task)
        if why:
            money.rate_not_approved(chat_kind.name, why)
            raise ServiceUnavailable()

    def prices_of(self, chat_kind: ChatKind) -> PriceTable | None:
        """What an answer costs when the provider does not say it. With a task: the catalogue's prices, those of the policy for models that the
        policy added, and nobody looks a price up. None: the live catalogue is asked. Raises for a chat behind a forwarder without any price."""
        policy = self.policy
        if chat_kind.task:
            own = task_policy(chat_kind.task)
            return PriceTable({**PRICES, **(policy.fallback_prices or {}), **own.prices}, policy.default_price or own.max_price)
        table = policy.price_table()
        if table is not None and not policy.fallback_prices and policy.default_price is None:
            raise ValueError(
                f"chat kind {chat_kind.name!r}: provider.base_url needs a price, because this process looks none up. Name a task in the kind, "
                'or set ChatPolicy(default_price={"input": ..., "output": ...}), USD per million tokens.'
            )
        return table

    def begin(
        self, owner, thread, text: str, client_id: uuid.UUID | None, turn_context: dict | None = None, *, now: datetime | None = None,
        attachments: list[uuid.UUID] | None = None,
    ) -> Opened:
        """Store the message and begin the answer. Raises `ServiceUnavailable`, `Forbidden`, `RateLimited` (or the host's `QuotaExceeded`), `InvalidContext`, `InvalidTurn`, `Busy`, `NotFound`."""
        self.ensure_available(turn_purpose(thread))
        now = now or timezone.now()
        from django_cfg.modules.django_llm.agent.chat.page import take_page

        page, turn_context = take_page(turn_context)  # before the kind sees the context: no kind refuses `_page`
        actor = as_actor(owner)
        scope_user = owner if actor is None else actor.user  # what `KindScope.user`, files and spend see: as before for a user
        try:
            chat_kind = kinds.get(thread.kind)
        except kinds.UnknownKind as err:
            raise NotFound(str(thread.pk)) from err
        from django_cfg.modules.django_llm.agent.chat.page import take_client

        client, turn_context = take_client(chat_kind, turn_context)  # like `_page`: before the kind's constraints and schema
        policy = self.policy
        money = policy.spend
        if policy.spend is not None and getattr(thread, "visitor", ""):
            money = policy.visitor_spend  # a visitor's thread books to the visitors' own allocation, never the users'
            if money is None:
                raise ServiceUnavailable()
        self._check_approved(chat_kind, policy)
        self.prices_of(chat_kind)  # raises before anything is stored
        if policy.provider is not None:
            for model in chain_of(chat_kind, policy):
                policy.provider.model_name(model)
            if chat_kind.attachments is not None:
                raise ValueError("Explicit chat providers do not yet support attachment inference.")
        constraints = chat_kind.message_constraints
        if constraints is not None:
            constraints.validate(text, turn_context)  # before the quota and before anything is stored
        context = parse_context(chat_kind, chat_kind.merge_context(thread.context, turn_context or {}))
        if policy.admit is not None and policy.admit(hook_actor(owner), thread, now) is False:
            raise Forbidden()
        resend = client_id is not None and self.message_model.objects.in_thread(thread).filter(role=rules.Role.USER, client_id=client_id).exists()
        files: list = []
        if attachments and not resend:  # a resend is served from storage: its files are already bound
            if chat_kind.attachments is None or self.attachment_store is None or (actor is not None and not actor.is_user):
                raise InvalidTurn("attachments", "not_enabled")
            files = self.attachment_store.lock_staged(scope_user, chat_kind.name, list(attachments), chat_kind.attachments)
            from django_cfg.modules.django_llm.agent.chat.attachments.delivery import can_read_everything

            if not can_read_everything(chat_kind.attachments, chain_of(chat_kind, self.policy), files):
                raise InvalidTurn("attachments", "model_cannot_read")  # `on_unreadable="refuse"`: before anything is stored
        if not resend:
            self.check_quota(owner, now, thread)  # the legacy message quota counts user messages; paid RETRY attempts reserve separately below
        else:
            self._check_attempts(thread, client_id)
        self._close_dead(self.message_model.objects.in_thread(thread))  # else the next question is refused as `busy`
        deps = chat_kind.make_deps(KindScope(user=scope_user, thread_id=thread.pk, kind=chat_kind.name, context=context, thread_context=thread.context, thread=thread, actor=actor, site=actor.site if actor is not None else "", client=client))
        store = DjangoTurnStore(thread)
        started = None
        ticket = None
        # Capture the exact connection and chain accepted with the reservation.
        # A later policy reload cannot move this attempt to another provider.
        snapshot = replace(
            policy,
            spend=money,
            visitor_spend=None,
            models=chain_of(chat_kind, policy),
            provider=policy.provider.model_copy(deep=True) if policy.provider is not None else None,
        ) if policy.spend is not None else None
        try:
            with transaction.atomic():  # ready chat and its allocation share the default transaction
                started = rules.start(store, text, client_id, now=now, max_chars=(constraints.max_text_chars if constraints is not None and constraints.max_text_chars is not None else policy.max_text_chars), stale_after_s=policy.stale_run_seconds, allow_empty=chat_kind.allows_empty_text(turn_context) or bool(files))
                if files and started.kind is rules.TurnKind.STARTED and self.attachment_store.bind(scope_user, [f.pk for f in files], started.user.id, chat_kind.name) != len(files):
                    raise InvalidTurn("attachments", "unavailable")
                if started.runs_model and money is not None:
                    self._validate_spend_kind(chat_kind, snapshot)
                    try:
                        ticket = self._money_call(
                            money.ledger.reserve,
                            money.request(scope_user, thread, started),
                            now=now,
                        )
                    except ServiceUnavailable as err:
                        if money is not policy.spend and getattr(err, "spend_code", "") == "allocation_spent":
                            raise SignInRequired("visitor_budget") from None  # the guests' money is spent; users go on
                        raise
            bound = tuple(self.attachment_model.objects.filter(message_id=started.user.id, status="attached").order_by("created_at")) if started.runs_model and chat_kind.attachments is not None and self.attachment_model is not None else ()
            if started.runs_model:
                self.remember(thread, context)
            if started.kind is not rules.TurnKind.LIVE and not thread.title and started.user.text:
                self.thread_model.objects.filter(pk=thread.pk, title="").update(title=chat_kind.title_of(started.user.text)[:200])
            prior = self.history_for_model(thread, chat_kind, before_seq=started.user.seq) if started.runs_model else []
            if started.runs_model and chat_kind.on_turn is not None:
                info = kinds.TurnInfo(text=started.user.text, history=tuple(prior), window=chat_kind.history_window, user_seq=started.user.seq, context=context)
                replaced = chat_kind.on_turn(deps, info)
                deps = deps if replaced is None else replaced
            person = facts_of(chat_kind.about_user, scope_user) if started.runs_model else None
            learner = None
            if started.runs_model and chat_kind.learns_user and scope_user is not None and profile.takes_tools(chain_of(chat_kind, policy)):
                spoken = "\n".join([str(h.get("content") or "") for h in prior if h.get("role") == "user"] + [started.user.text or ""])
                learner = profile.tool_for(scope_user, spoken)
            web = self._web_turn(thread, scope_user) if started.runs_model and chat_kind.web else None
            moment = moment_of(
                chat_kind.right_now, deps, now, client=client, user=scope_user, visits=self._visits(thread, chat_kind, started.user.seq),
            ) if started.runs_model else None
            return Opened(thread, chat_kind, started, deps, prior, store, bound, snapshot, ticket, page, client, person, learner, web, moment=moment)
        except BaseException:
            if ticket is not None and money is not None:
                self._release_reserved(money, ticket)
            if started is not None and started.runs_model:
                # A preparation exception must not leave a running row. If the
                # transaction rolled back there simply is no row to close.
                try:
                    rules.finish(store, started.assistant.id, status=rules.Status.ERROR, text="", error_code=rules.ErrorCode.FAILED)
                except Exception:
                    log.warning("chat: preparation closure failed answer=%s", started.assistant.id)
            raise

    def _visits(self, thread, chat_kind: ChatKind, before_seq: int) -> list[datetime]:
        """When the person wrote in this thread before this message; nothing is read for a kind that does not tell the last visit."""
        told = chat_kind.right_now
        if told is False or (isinstance(told, (tuple, list)) and "last_visit" not in told):
            return []
        rows = self.message_model.objects.in_thread(thread).filter(role=rules.Role.USER, seq__lt=before_seq)
        return list(rows.order_by("-seq").values_list("created_at", flat=True)[:VISITS_OF])

    def _web_turn(self, thread, user) -> Any:
        """Everything the web tools depend on that is stored: the person's own words, what this thread has called, whether it holds a file."""
        from django_cfg.modules.django_llm.agent.web.policy import WebTurn

        rows = self.message_model.objects.in_thread(thread)
        called, read, code = self._called_before(rows.filter(role=rules.Role.ASSISTANT))
        files = self.attachment_model
        return WebTurn(
            thread=f"{thread._meta.label_lower}:{thread.pk}",
            user=None if user is None else user.pk,
            words=tuple(rows.filter(role=rules.Role.USER).order_by("-seq").values_list("text", flat=True)[:WEB_WORDS_OF])[::-1],
            called=called,
            read_before=read,
            code=code,
            files=files is not None and files.objects.filter(message__in=rows.values("pk")).exists(),
            visitor=user is None or bool(getattr(thread, "visitor", "")),
        )

    @staticmethod
    def _called_before(answers) -> tuple[frozenset[str], bool, bool]:
        """The tools that the thread's answers have called, whether one read a web page, and whether one found something like a code. Newest first and only up to a row whose mark speaks for all
        before it, as a rule the last one: a thread is read through once, when the web is switched on for a chat that has long been going."""
        called: set[str] = set()
        read, code, below = False, False, None
        while True:
            older = answers if below is None else answers.filter(seq__lt=below)
            rows = list(older.order_by("-seq").values_list("seq", "tool_calls")[: 2 if below is None else 50])
            for below, calls in rows:
                names, whole = called_in(calls)
                called |= names
                read = read or read_a_page(calls)
                code = code or marked(calls, "code")
                if whole:
                    return frozenset(called), read, code
            if not rows:
                return frozenset(called), read, code

    def _validate_spend_kind(self, chat_kind: ChatKind, policy: ChatPolicy) -> None:
        from django_cfg.modules.django_llm.agent.runtime.bounded_model import validate_paid_kind

        if policy.spend is None:
            raise ServiceUnavailable()
        if self.model_factory is not None:
            raise ServiceUnavailable()  # no alternate/factory route around paid dispatch
        self._money_call(
            validate_paid_kind, policy.spend.config, policy.provider, chat_kind,
            chain_of(chat_kind, policy),
        )

    @staticmethod
    def _money_call(operation, *args, **kwargs):
        try:
            return operation(*args, **kwargs)
        except Exception as exc:
            # Accounting exceptions can contain DB parameters. Keep diagnostics
            # to sanitized classifications, never exception bodies/tracebacks.
            code = exc.code if isinstance(exc, SpendDenied) else "accounting_unavailable"
            if code == "allocation_spent":
                money.budget_spent("the chat's own allocation")
            log.warning("chat monetary admission refused code=%s", code)
            refused = ServiceUnavailable()
            refused.spend_code = code  # sanitized classification only (SpendDenied codes are a fixed vocabulary)
            raise refused from None

    @staticmethod
    def _release_reserved(spend: MonetaryPolicy, ticket: SpendTicket) -> bool:
        try:
            return bool(spend.ledger.release_unstarted(ticket))
        except Exception:
            log.warning(
                "chat monetary reservation retained answer=%s reason=release_unavailable",
                ticket.request.identity.answer_id,
            )
            return False

    def _reported_or(self, chat_kind: ChatKind, *, offline: bool) -> Pricer:
        """Prices from the table alone, where nobody is to look one up; else the price list with the table behind it."""
        policy = self.policy
        table = self.prices_of(chat_kind)
        if table is not None and (policy.price_table() is not None or policy.spend is None):
            return functools.partial(price_reported, prices=table)
        table = table or PriceTable(policy.fallback_prices, policy.default_price)
        return functools.partial(price_run, offline=offline, fallback_prices=table.fallback_prices, default_price=table.default_price)

    def fallback_pricer(self, chat_kind: ChatKind | None = None) -> Pricer | None:
        """The registry pricer with the policy's tables behind it, so an unknown slug is estimated, not free. None without tables.
        A kind with a task, and any chat behind a forwarder: what the provider reported, else the table."""
        policy = self.policy
        if chat_kind is not None and (chat_kind.task or policy.price_table() is not None):
            return self._reported_or(chat_kind, offline=False)
        if policy.fallback_prices is None and policy.default_price is None:
            return None
        return functools.partial(price_run, fallback_prices=policy.fallback_prices, default_price=policy.default_price)

    def after_answer(self, opened: Opened, outcome: RunOutcome, status: rules.Status) -> None:
        """Runs after the answer is stored (sync, in the finalize): the host's `on_answer`, then the LLM title. Neither can lose the answer."""
        answer_id = opened.turn.assistant.id
        if self.on_answer is not None:
            try:
                self.on_answer(self.message_model.objects.get(pk=answer_id), outcome)
            except Exception:  # noqa: BLE001 - a hook must not lose a stored answer
                log.exception("chat: on_answer failed for %s", opened.kind.name)
        completion_policy = opened.dispatch_policy or self.policy
        models = None if completion_policy.spend is not None else parse_chain(completion_policy.title_models)
        if models and status is rules.Status.DONE and not self.message_model.objects.in_thread(opened.thread).filter(
            role=rules.Role.ASSISTANT, status=rules.Status.DONE
        ).exclude(pk=answer_id).exists():
            try:
                from django_cfg.modules.django_llm.agent.chat import titles

                # A job that takes no `provider` fails here and the fallback title stays: it would ask with the global key.
                provider = completion_policy.provider
                connection = {} if provider is None else {"provider": provider, "prices": self.prices_of(opened.kind)}
                (self.title_job or titles.spawn)(self.thread_model, opened.thread.pk, models, **connection)
            except Exception:  # noqa: BLE001 - the fallback title stays
                log.exception("chat: could not start the title job")

    def cancel(self, thread, message_id: uuid.UUID, *, now: datetime | None = None) -> str:
        """Ask a running answer of `thread` to stop; returns its status: `cancelling` (asked; the run ends within a poll and is stored
        `cancelled` with what it said) or the status it already has (`done`, `error`, `cancelled`). A `running` row past the stale window is
        dead: it is closed as `error` here. Raises `NotFound` for no such answer of this thread."""
        store = DjangoTurnStore(thread)
        row = store.progress(message_id)
        if row is None or row.role is not rules.Role.ASSISTANT:
            raise NotFound(str(message_id))
        if row.status is not rules.Status.RUNNING:
            return row.status.value
        if self._stale(row, now or timezone.now()):
            store.reap((now or timezone.now()) - timedelta(seconds=self.policy.stale_run_seconds))
            self._close_dead(self.message_model.objects.in_thread(thread))
            refreshed = store.progress(message_id)
            return refreshed.status.value if refreshed is not None else rules.Status.ERROR.value
        self.cancel_signal.request(message_id)
        return "cancelling"

    def _stale(self, row: rules.Progress, now: datetime) -> bool:
        too_old = row.created_at is not None and row.created_at < now - timedelta(seconds=self.policy.stale_run_seconds)
        return too_old or self.pulse.stopped(row.id)

    def attach(self, thread, message_id: uuid.UUID, cursor: Cursor | None = None) -> AsyncIterator[str]:
        """The frames of an answer written by someone else (another tab, a reconnect), read from storage: `run` with `resume`, the
        text past `cursor.text_offset`, the steps and parts past `cursor.after`, then the closing frame once the answer is closed.
        Raises `NotFound` (sync, before anything streams) for no such answer of this thread."""
        try:
            chat_kind = kinds.get(thread.kind)
        except kinds.UnknownKind as err:
            raise NotFound(str(thread.pk)) from err
        store = DjangoTurnStore(thread)
        row = store.progress(message_id)
        if row is None or row.role is not rules.Role.ASSISTANT:
            raise NotFound(str(message_id))
        asked = self.message_model.objects.in_thread(thread).filter(role=rules.Role.USER, seq__lt=row.seq).order_by("-seq").values_list("client_id", flat=True).first()
        run = RunEvent(thread_id=str(thread.pk), message_id=str(message_id), client_id=str(asked) if asked else None, seq=row.seq, resume=True)
        return self._follow(thread, store, chat_kind, run, message_id, cursor or Cursor())

    def _follow(self, thread, store: DjangoTurnStore, chat_kind: ChatKind, run: RunEvent, message_id: uuid.UUID, cursor: Cursor) -> AsyncIterator[str]:
        policy = self.policy

        def reap() -> None:
            store.reap(timezone.now() - timedelta(seconds=policy.stale_run_seconds))
            self._close_dead(self.message_model.objects.in_thread(thread))

        level = chat_kind.trace_level or int(chat_kind.shows_steps and cursor.steps)
        return follow(
            lambda: store.progress(message_id), Tailer(run, cursor, level),
            poll_s=policy.tail_poll_s, ping_s=policy.ping_s, is_stale=lambda row: self._stale(row, timezone.now()), reap=reap,
        )

    def _price_tally(self, chat_kind: ChatKind, tally: UsageTally) -> float | None:
        """The cost of a run that ended without the source's usage. Offline: this runs while the run is closing and must not wait on a catalogue fetch."""
        pricer = self.pricer or self._reported_or(chat_kind, offline=True)
        return pricer(tally, tally.model).cost_usd

    async def frames(self, opened: Opened, *, driver_config: DriverConfig | None = None) -> AsyncIterator[str]:
        """SSE strings of an opened turn. A `LIVE` turn (a resend of a running answer) is followed from storage, from the start."""
        turn = opened.turn
        answer = turn.assistant
        client_id = turn.user.client_id
        run = RunEvent(thread_id=str(opened.thread.pk), message_id=str(answer.id), client_id=str(client_id) if client_id else None, seq=answer.seq)
        if turn.kind is rules.TurnKind.LIVE:
            async for chunk in self._follow(opened.thread, opened.store, opened.kind, RunEvent(thread_id=run.thread_id, message_id=run.message_id, client_id=run.client_id, seq=run.seq, resume=True), answer.id, Cursor(steps=opened.steps)):
                yield chunk
            return
        if turn.kind is rules.TurnKind.REPLAY:
            yield encode_sse(run, "widget", seq=1)
            for position, event in enumerate(replay_events(answer), start=2):
                yield encode_sse(event, "widget", seq=position)
            return

        # Only a winning dispatcher owns the monitor and may finalize its hold.
        # A second iterator follows storage, even if it holds the same Opened.
        attempt = None
        paid_policy = opened.dispatch_policy
        spend = paid_policy.spend if paid_policy is not None else None
        if spend is None and self.policy.spend is not None:
            # A legacy begin cannot be upgraded into a paid dispatch without a
            # reservation. Leave any existing writer's row alone; a rollout
            # drains legacy producers before admitting the monetary policy.
            raise ServiceUnavailable()
        if spend is not None:
            from asgiref.sync import sync_to_async
            from django_cfg.modules.django_llm.agent.runtime.bounded_model import BoundedAttempt

            ticket = opened.spend_ticket
            if ticket is None or (
                ticket.request.identity.answer_id != answer.id
                or ticket.request.identity.thread_id != opened.thread.pk
                or ticket.request.identity.user_message_id != turn.user.id
                or ticket.request.identity.client_id != turn.user.client_id
                or ticket.request.bound_fingerprint != spend.config.fingerprint
            ):
                raise ServiceUnavailable()
            try:
                self._validate_spend_kind(opened.kind, paid_policy)
                await sync_to_async(self.ensure_available)(turn_purpose(opened.thread))
                progress = await sync_to_async(opened.store.progress)(answer.id)
                if progress is None or progress.status is not rules.Status.RUNNING:
                    await sync_to_async(self._release_reserved)(spend, ticket)
                    if progress is not None:
                        async for chunk in self._follow(opened.thread, opened.store, opened.kind, run, answer.id, Cursor(steps=opened.steps)):
                            yield chunk
                    return
            except BaseException:
                released = await sync_to_async(self._release_reserved)(spend, ticket)
                if released:
                    await _close_unrun(opened.store, answer.id, opened.kind)
                # A losing iterator must never close a producer that already
                # won the durable dispatch claim.
                raise
            try:
                claimed = await sync_to_async(self._money_call)(
                    spend.ledger.claim_dispatch, ticket, now=timezone.now(),
                )
            except BaseException:
                # A lost commit acknowledgement is uncertain. Only a successful
                # RESERVED -> RELEASED fence proves that no dispatcher won.
                released = await sync_to_async(self._release_reserved)(spend, ticket)
                if released:
                    await _close_unrun(opened.store, answer.id, opened.kind)
                raise
            if not claimed:
                async for chunk in self._follow(opened.thread, opened.store, opened.kind, run, answer.id, Cursor(steps=opened.steps)):
                    yield chunk
                return
            try:
                attempt = BoundedAttempt(spend.config, paid_policy.provider, purpose=turn_purpose(opened.thread))
            except BaseException:
                # There is no monitor to prove no physical request. The durable
                # claim remains held; no provider factory has run.
                await _close_unrun(opened.store, answer.id, opened.kind)
                raise

        store, chat_kind = opened.store, opened.kind
        try:
            out = StreamRunResult()
            quiet = chat_kind.shows_steps
            recorder = Recorder(chat_kind.recorded_level, guided_by=chat_kind.prompt_version, quiet=quiet, sends=opened.steps or not quiet) if chat_kind.recorded_level > 0 else None
            sink = (self.trace_sink or MessageJsonSink)(store, answer.id) if recorder is not None else None
        except BaseException:
            try:
                await _close_unrun(store, answer.id, chat_kind)
            finally:
                if attempt is not None:
                    await self._finish_spend(opened, attempt)
            raise

        after_a_page = any(item.get("read_a_page") for item in opened.history) or (opened.web is not None and opened.web.read_before)

        def calls_of() -> list[dict]:
            """The run's calls, behind the mark of what the thread has done."""
            if opened.web is None and not after_a_page:
                return list(out.tool_calls)
            return [mark(read=after_a_page or out.read_a_page, called=opened.web.called if opened.web is not None else None, ours=out.web_tools, code=out.holds_a_code), *out.tool_calls]

        def parts_of(state: RunState) -> list[dict]:
            return [{"kind": p.kind, "data": p.data, "event_seq": p.event_seq, "text_offset": p.text_offset} for p in state.payloads]

        def on_flush(state: RunState) -> None:
            rules.flush(store, answer.id, text=state.text, parts=parts_of(state), tool_calls=calls_of())
            if sink is not None and recorder is not None and (recorder.changed or not recorder.quiet):
                sink.write(recorder.doc())

        def on_finish(outcome: RunOutcome) -> None:
            state = outcome.state
            status = {"done": rules.Status.DONE, "error": rules.Status.ERROR}.get(outcome.status, rules.Status.CANCELLED)
            code = (outcome.error_code if outcome.error_code in rules.ErrorCode._value2member_map_ else "failed") if status is rules.Status.ERROR else ""
            trace = {}
            if type(sink) is MessageJsonSink and hasattr(self.message_model, "trace"):
                trace = {"trace": recorder.doc()}  # with the write that closes the row
            elif sink is not None and recorder is not None:
                sink.flush(recorder.doc())  # before the row closes: a follower that sees the closed row finds the whole trace
            if status is rules.Status.DONE and self._answered_again(store, answer.id):
                status = rules.Status.CANCELLED  # closed too early and asked again: one question has one answer
            rules.finish(
                store, answer.id, status=status, text=state.text, error_code=code,
                parts=parts_of(state), tool_calls=calls_of(),
                tokens_in=state.tokens_in or 0, tokens_out=state.tokens_out or 0, cost_usd=state.cost_usd,
                latency_ms=outcome.latency_ms, model=state.model or "", prompt_version=chat_kind.prompt_version, **trace,
            )
            if status is rules.Status.DONE:
                answering.learn(chat_kind.name, bool(getattr(opened.thread, "visitor", "")), works=True)
                money.works(state.model or "")
            elif status is rules.Status.ERROR and code == "unavailable" and not outcome.retryable:
                answering.learn(chat_kind.name, bool(getattr(opened.thread, "visitor", "")), works=False)
            try:
                self.cancel_signal.clear(answer.id)
            except Exception:  # noqa: BLE001 - the flag expires on its own
                log.warning("chat: could not clear the cancel flag of %s", answer.id, exc_info=True)
            log_run(chat_kind, answer.id, opened.thread.pk, status, state, outcome, len(out.tool_calls), len(opened.attachments))
            policy = chat_kind.attachments
            if status is rules.Status.DONE and opened.attachments and policy is not None and policy.keep_days == 0 and self.attachment_store is not None:
                try:
                    self.attachment_store.expire(list(opened.attachments))  # keep_days=0: the model has seen it, nothing is kept
                except Exception:  # noqa: BLE001 - a deletion that fails is retried by `chat_reap`; the answer is already stored
                    log.warning("chat attachments: could not delete the files of a finished turn", exc_info=True)
            self.after_answer(opened, outcome, status)

        source = None
        try:
            cfg = driver_config or DriverConfig(ping_s=self.policy.ping_s, max_run_s=chat_kind.limits.timeout_s)
            driver = RunDriver(cfg, lock=self.lock, hooks=RunHooks(on_flush=on_flush, on_finish=on_finish))
            paid_model = None if attempt is None else build_model(
                chain_of(chat_kind, paid_policy),
                provider=paid_policy.provider, paid_attempt=attempt,
            )

            async def answer_events() -> AsyncIterator[Any]:
                # Files are read inside the run: the reader has the `run` frame and pings meanwhile, Stop works, the time limit
                # counts, and whatever fails here ends in one `error` frame instead of a connection that just breaks.
                model = paid_model if paid_model is not None else self.model_for(chat_kind)
                prompt, history = turn.user.text, opened.history
                words = own_words(history, prompt)  # before the files are read into both
                if chat_kind.attachments is not None and self.attachment_store is not None and (opened.attachments or any(h.get("attachments") for h in history)):
                    from django_cfg.modules.django_llm.agent.chat.attachments.delivery import resolve

                    prompt, history = await resolve(opened, self.attachment_store, chain_of(chat_kind, self.policy), recorder)
                events = kind_source(
                    chat_kind, opened.deps, history, prompt, model=model, out=out,
                    pricer=self.pricer or self.fallback_pricer(chat_kind), price_timeout_s=self.policy.price_timeout_s,
                    trace=recorder, page=opened.page, client=opened.client if chat_kind.client_in_prompt else None, person=opened.person, moment=opened.moment, learner=opened.learner, words=words, web=opened.web, **({"paid_attempt": attempt} if attempt is not None else {}),
                )
                async with aclosing(events):
                    async for event in events:
                        if recorder is not None and isinstance(event, TextDeltaEvent):
                            recorder.heard(event.delta)  # a step stands behind the words before it
                        yield event

            source = answer_events()
            # The whole turn (host factory models, attachment reads, tools, retrieval) runs under "chat" ("chat.anonymous" for a visitor)
            # unless the host set a purpose.
            source = under_purpose(source, turn_purpose(opened.thread))
            driven = await driver.open(
                source, run=run, key=f"chat:{opened.thread.pk}" if self.lock else None, feed=recorder,
                tally=out.usage, price_tally=functools.partial(self._price_tally, chat_kind), cancel=self._cancel_probe(answer.id),
            )
        except BaseException:
            try:
                if source is not None:
                    await source.aclose()
            finally:
                try:
                    await _close_unrun(store, answer.id, chat_kind)
                finally:
                    if attempt is not None:
                        await self._finish_spend(opened, attempt)
            raise
        stream = self.pulse.during(driven.frames(), answer.id)
        if attempt is not None:
            # Finalize inside the producer, so detached runs keep their hold and
            # open transport until the actual producer stops.
            stream = self._accounted_stream(stream, opened, attempt)
        if chat_kind.detach:
            stream = detached(stream)
        try:
            async for chunk in stream:
                yield chunk
        finally:
            await stream.aclose()

    async def _accounted_stream(self, stream, opened: Opened, attempt) -> AsyncIterator[str]:
        try:
            async for chunk in stream:
                yield chunk
        finally:
            try:
                await stream.aclose()
            finally:
                await self._finish_spend(opened, attempt)

    async def _finish_spend(self, opened: Opened, attempt) -> None:
        from asgiref.sync import sync_to_async

        spend = opened.dispatch_policy.spend
        ticket = opened.spend_ticket
        try:
            # Fence future HTTP dispatch before using the local zero-call proof.
            await attempt.aclose()
            if attempt.dispatched_requests == 0:
                await sync_to_async(spend.ledger.settle)(
                    ticket, charged_micro_usd=0,
                    receipt_id=f"no-dispatch:{ticket.request.identity.answer_id}",
                )
            else:
                # Settle only on the provider's own charge for every physical
                # request (BoundedAttempt.receipt). Estimates, errors, cut or
                # cancelled streams keep the full hold as "unknown".
                found = attempt.receipt()
                settled = False
                if found is not None and found[0] <= ticket.request.reserve_micro_usd:
                    try:
                        await sync_to_async(spend.ledger.settle)(
                            ticket, charged_micro_usd=found[0], receipt_id=found[1],
                        )
                        settled = True
                    except Exception:  # noqa: BLE001 - a refused settlement keeps the full hold
                        log.warning(
                            "chat monetary settlement refused answer=%s; holding unknown",
                            ticket.request.identity.answer_id,
                        )
                if not settled:
                    await sync_to_async(spend.ledger.hold_unknown)(ticket)
        except BaseException:
            # Answer persistence has already run. Lost settlement leaves the
            # durable full reservation intact and is visible to operators.
            log.warning(
                "chat monetary reservation retained answer=%s reason=settlement_unavailable",
                ticket.request.identity.answer_id,
            )

    def _cancel_probe(self, message_id: uuid.UUID) -> Callable[[], Any]:
        from asgiref.sync import sync_to_async

        requested = sync_to_async(self.cancel_signal.requested)

        async def probe() -> bool:
            return bool(await requested(message_id))

        return probe


def log_run(chat_kind: ChatKind, message_id: Any, thread_id: Any, status: rules.Status, state: RunState, outcome: RunOutcome, tools: int, files: int = 0) -> None:
    """One INFO line per run: ids, kind, model, tokens, cost, latency, tool count. Never the user's text, the answer or tool arguments."""
    try:
        log.info(
            "chat run kind=%s status=%s model=%s tokens_in=%d tokens_out=%d cost_usd=%s latency_ms=%d tools=%d files=%d thread=%s message=%s",
            chat_kind.name, status.value, state.model or "-", state.tokens_in or 0, state.tokens_out or 0,
            "-" if state.cost_usd is None else f"{state.cost_usd:.6f}", outcome.latency_ms or 0, tools, files, thread_id, message_id,
        )
    except Exception:  # noqa: BLE001 - a log line must not lose a stored answer
        log.exception("chat: could not write the run log line")


async def _close_unrun(store: DjangoTurnStore, message_id: Any, chat_kind: ChatKind) -> None:
    from asgiref.sync import sync_to_async

    await sync_to_async(rules.finish)(store, message_id, status=rules.Status.ERROR, text="", error_code="failed", prompt_version=chat_kind.prompt_version)
