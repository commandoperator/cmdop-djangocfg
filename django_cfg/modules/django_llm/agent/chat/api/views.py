"""The views of the chat API. Thin over `ChatService`; mounted by `urls()` with the service and the host's names as initkwargs.

Someone else's thread is the same 404 as a missing one. The answer is `text/event-stream` (the widget wire); it is declared in
the schema as a `oneOf` of frame schemas, and every refusal before it is problem+json (`problems.py`).
"""

from __future__ import annotations

import dataclasses
from collections.abc import Callable
from typing import Any

from django.http import FileResponse, StreamingHttpResponse
from django.urls import reverse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter
from rest_framework import status
from rest_framework.negotiation import DefaultContentNegotiation
from rest_framework.parsers import JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.renderers import JSONRenderer
from rest_framework.response import Response
from rest_framework.views import APIView

from django_cfg.modules.django_llm.agent.bus.events import SSE_HEADERS
from django_cfg.modules.django_llm.agent.chat.actor import ChatActor, ip_key, request_actor
from django_cfg.modules.django_llm.agent.chat.api import serializers as s
from django_cfg.modules.django_llm.agent.chat.api.frames import FRAME
from django_cfg.modules.django_llm.agent.chat.api.problems import PROBLEM_MEDIA_TYPE, DictationProblemSerializer, Problem, ProblemMixin
from django_cfg.modules.django_llm.agent.chat.api.schema import RETRY_AFTER, ChatSchema, Doc, problems
from django_cfg.modules.django_llm.agent.chat.attachments.store import is_inline, policy_of
from django_cfg.modules.django_llm.agent.chat.errors import InvalidKind, NotFound, SignInRequired, QuotaExceeded
from django_cfg.modules.django_llm.agent.chat import visitors as visitor_tokens
from django_cfg.modules.django_llm.agent.chat.service import ChatService
from django_cfg.modules.django_llm.agent.chat.tail import Cursor
from django_cfg.modules.django_visitor_geo import get_geo

STREAM_MEDIA_TYPE = "text/event-stream"
STEPS = OpenApiParameter(
    "steps", int, OpenApiParameter.QUERY, required=False, enum=[1],
    description="`1`: this client draws what the agent does, so send the `trace_step` frames, or the stored `trace`, of a chat that records them quietly (`ChatKind.steps`). Without it such a chat sends none.",
)


def asks_for_steps(request) -> bool:
    return request.query_params.get("steps") == "1"



class JsonNegotiation(DefaultContentNegotiation):
    """Always answer in JSON: the stream route is called with `Accept: text/event-stream`, which no DRF renderer serves,
    and a refusal before the stream must still be readable (the default would be a 406)."""

    def select_renderer(self, request, renderers, format_suffix=None):
        return renderers[0], renderers[0].media_type


class ChatView(ProblemMixin, APIView):
    """Base of the kit's views. The host never subclasses it: `urls()` sets the attributes."""

    service: ChatService | None = None
    operation_id_prefix = "chat"
    tag = "chat"
    default_kind: str | None = None
    gate: Callable[[Any], None] | None = None  # called after authentication and throttles; may raise `ServiceUnavailable` or any chat error
    actor_of: Callable[[Any], Any] | None = None  # request -> the actor passed to the service; default `request_actor(...)`
    visitors: Any = None  # `VisitorTokens` on a public mount; None = signed-in users only
    ip_of: Callable[[Any], str] | None = None  # request -> client address, for per-IP counters
    public_kinds: tuple[str, ...] | None = None  # kinds a visitor may start; None = any (a public mount always sets it)
    docs: dict[str, Doc] = {}

    schema = ChatSchema()
    renderer_classes = [JSONRenderer]
    parser_classes = [JSONParser]
    content_negotiation_class = JsonNegotiation

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        if self.gate is not None:
            self.gate(request)

    def actor(self, request) -> Any:
        """Who is asking, once per request: `actor_of(request)` (the host's rule, e.g. a `ChatActor` with the request's site),
        else the signed-in user. Tools read the site from `KindScope.site`."""
        cached = getattr(request, "_chat_actor", None)
        if cached is None:
            cached = self.actor_of(request) if self.actor_of is not None else request_actor(request, visitors=self.visitors, ip_of=self.ip_of)
            request._chat_actor = cached
        return cached

    def thread_of(self, request, thread_id):
        return self.service.get(self.actor(request), thread_id)

    def require_user(self, request) -> None:
        """Routes for signed-in users only (files, search): on a public mount a visitor gets the same 404 as a missing route."""
        if not getattr(request.user, "is_authenticated", False):
            raise NotFound("route")

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        from django.utils.cache import patch_vary_headers

        patch_vary_headers(response, ("Authorization", "Cookie", visitor_tokens.HEADER))  # one URL, different actors
        return response

    def attachment_store(self):
        """The service's attachment store, or `NotFound`: a host without the table has no such routes to answer."""
        store = self.service.attachment_store
        if store is None:
            raise NotFound("attachments")
        return store

    def signed_url(self, request, row, token: str) -> str:
        namespace = request.resolver_match.namespace if request.resolver_match else ""
        name = f"{namespace}:attachment-content" if namespace else "attachment-content"
        return request.build_absolute_uri(f"{reverse(name, kwargs={'attachment_id': row.pk})}?t={token}")

    def message_context(self, request, kind: str) -> dict:
        """Context of `MessageSerializer`: the kind (for the trace) and the minting of fresh attachment links for this reader."""
        context: dict[str, Any] = {"kind": kind}
        store = self.service.attachment_store
        if store is not None:
            def make(row) -> str:
                try:
                    policy = policy_of(row.chat_kind)
                except NotFound:
                    return ""  # the kind lost its policy: the chip stays, the link does not
                return store.url(row, request.user.pk, policy, lambda r, token: self.signed_url(request, r, token))

            context["attachment_url"] = make
        return context


class ThreadsView(ChatView):
    """Your sessions: the list (only those with messages, newest activity first) and a new empty one."""

    docs = {
        "GET": Doc(
            "threads_list", "List your chats",
            {200: s.ThreadListItemSerializer(many=True), **problems(401)},
            parameters=(OpenApiParameter("kind", str, OpenApiParameter.QUERY, required=False, description="Only chats of this kind."),),
        ),
        "POST": Doc("threads_create", "Start a chat", {201: s.ThreadSerializer, **problems(400, 401)}, request=s.NewThreadSerializer),
    }

    def get(self, request):
        actor = self.actor(request)
        if isinstance(actor, ChatActor) and not actor.is_user and self.visitors is not None:
            raise NotFound("threads")  # a visitor has no list: the widget offers "New chat" only
        found = self.service.list_for(actor, kind=request.query_params.get("kind"), only_with_messages=True)
        return Response(s.ThreadListItemSerializer(found, many=True).data)

    def post(self, request):
        body = s.NewThreadSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        data = dict(body.validated_data)
        actor = self.actor(request)
        visiting = isinstance(actor, ChatActor) and actor.is_visitor and self.public_kinds
        kind = data.pop("kind", None) or (self.public_kinds[0] if visiting else self.default_kind)
        if not kind:
            raise InvalidKind("")
        if isinstance(actor, ChatActor) and actor.kind == "nobody" and self.visitors is not None:
            raise SignInRequired()  # a public mount without a live token: get one (POST visitor/) or sign in
        if isinstance(actor, ChatActor) and actor.is_visitor and self.public_kinds is not None and kind not in self.public_kinds:
            raise InvalidKind(kind)
        thread = self.service.create(actor, kind, **data)
        return Response(s.ThreadSerializer(thread).data, status=status.HTTP_201_CREATED)


class ThreadView(ChatView):
    """One session with its messages (the newest page, oldest first)."""

    docs = {"GET": Doc("threads_retrieve", "Load a chat", {200: s.ThreadDetailSerializer, **problems(401, 404)}, parameters=(STEPS,))}

    def get(self, request, thread_id):
        thread = self.thread_of(request, thread_id)
        messages = s.MessageSerializer(self.service.page(thread), many=True, context={**self.message_context(request, thread.kind), "steps": asks_for_steps(request)})
        return Response({**s.ThreadSerializer(thread).data, "messages": messages.data})


class MessagesView(ChatView):
    """Send a message and stream the answer (`text/event-stream`, the widget wire)."""

    docs = {
        "POST": Doc(
            "messages_create", "Send a message, stream the answer",
            {(200, STREAM_MEDIA_TYPE): FRAME, **problems(400, 401, 403, 404, 409, 429, 503)},
            request=s.SendSerializer, parameters=(RETRY_AFTER, STEPS),
        )
    }

    def post(self, request, thread_id):
        self.service.ensure_available()  # 503 before anything is read or stored
        thread = self.thread_of(request, thread_id)
        body = s.SendSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        data = body.validated_data
        opened = self.service.begin(
            self.actor(request), thread, data["text"], data.get("client_id"), data.get("context"),
            attachments=[a["id"] for a in data.get("attachments") or []],
        )
        if opened.moment is not None:
            opened = dataclasses.replace(opened, moment=opened.moment.with_request(timezone=request.META.get("HTTP_X_TIMEZONE", "").strip(), geo=get_geo(request)))
        if asks_for_steps(request):
            opened = dataclasses.replace(opened, steps=True)
        return StreamingHttpResponse(self.service.frames(opened), content_type=STREAM_MEDIA_TYPE, headers=SSE_HEADERS)  # a resend of a running answer streams it from storage


class MessageStreamView(ChatView):
    """Follow an answer from storage: a second tab, or a reconnect after the connection dropped."""

    docs = {
        "GET": Doc(
            "messages_stream", "Follow an answer being written",
            {(200, STREAM_MEDIA_TYPE): FRAME, **problems(400, 401, 404)},
            parameters=(
                OpenApiParameter("after", int, OpenApiParameter.QUERY, required=False, description="The last frame `id:` the client holds; only later steps and parts are sent. The `Last-Event-ID` header is read when this is left out. Default 0."),
                OpenApiParameter("text_offset", int, OpenApiParameter.QUERY, required=False, description="How much of the answer's text the client holds, in UTF-16 code units (a JavaScript `string.length`). Default 0."),
                STEPS,
            ),
        )
    }

    def get(self, request, thread_id, message_id):
        thread = self.thread_of(request, thread_id)
        raw_after = request.query_params.get("after")
        if raw_after is None:
            raw_after = request.headers.get("Last-Event-ID")
        try:
            after = int(raw_after) if raw_after not in (None, "") else 0
            offset = int(request.query_params.get("text_offset") or 0)
        except ValueError:
            return Problem(400, "invalid", "after and text_offset must be whole numbers.").response()
        if after < 0 or offset < 0:
            return Problem(400, "invalid", "after and text_offset must not be negative.").response()
        frames = self.service.attach(thread, message_id, Cursor(after=after, text_offset=offset, steps=asks_for_steps(request)))
        return StreamingHttpResponse(frames, content_type=STREAM_MEDIA_TYPE, headers=SSE_HEADERS)


class MessageCancelView(ChatView):
    """Ask a running answer to stop. What it had said is kept and the message reads `cancelled`."""

    docs = {"POST": Doc("messages_cancel", "Stop an answer being written", {200: s.CancelSerializer, 202: s.CancelSerializer, **problems(401, 404)})}

    def post(self, request, thread_id, message_id):
        thread = self.thread_of(request, thread_id)
        state = self.service.cancel(thread, message_id)
        return Response(s.CancelSerializer({"status": state}).data, status=status.HTTP_202_ACCEPTED if state == "cancelling" else status.HTTP_200_OK)


class PartAckView(ChatView):
    """The browser's verdict on a `ui_payload` part of an answer: applied, or refused and why."""

    docs = {
        "POST": Doc(
            "parts_ack", "Report what became of a ui payload",
            {200: s.PartSerializer, **problems(400, 401, 404)},
            request=s.AckSerializer,
        )
    }

    def post(self, request, thread_id, message_id, index):
        thread = self.thread_of(request, thread_id)
        body = s.AckSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        part = self.service.ack_part(thread, message_id, index, applied=body.validated_data["applied"], reason=body.validated_data.get("reason", ""))
        return Response(s.PartSerializer(part).data)


class SearchView(ChatView):
    """Search across your chats by meaning (optional: mounted when the host passes `search=` to `urls()`)."""

    search: Callable[..., list] | None = None  # (user, query, *, kind, limit) -> list[Hit]
    docs = {
        "GET": Doc(
            "search", "Search your chats",
            {200: s.SearchHitSerializer(many=True), **problems(400, 401, 503)},
            parameters=(
                OpenApiParameter("q", str, OpenApiParameter.QUERY, required=True, description="What to look for, in any language."),
                OpenApiParameter("kind", str, OpenApiParameter.QUERY, required=False, description="Only chats of this kind."),
                OpenApiParameter("limit", int, OpenApiParameter.QUERY, required=False, description="At most this many hits (1-20, default 8)."),
            ),
        )
    }

    def get(self, request):
        query = (request.query_params.get("q") or "").strip()
        if not query:
            return Problem(400, "invalid", "q is required.").response()
        try:
            limit = max(1, min(20, int(request.query_params.get("limit", 8))))
        except ValueError:
            return Problem(400, "invalid", "limit must be a number.").response()
        self.require_user(request)
        hits = self.search(request.user, query[:500], kind=request.query_params.get("kind"), limit=limit)
        return Response(s.SearchHitSerializer([vars(h) if not isinstance(h, dict) else h for h in hits], many=True).data)


class AttachmentsView(ChatView):
    """Upload a file for a later message. It stays private to you and is deleted after a day unless a message carries it."""

    parser_classes = [MultiPartParser]
    docs = {
        "POST": Doc(
            "attachments_create", "Upload a file to attach to a message",
            {201: s.AttachmentSerializer, **problems(400, 401, 404, 413, 415, 429, 503)},
            request=s.AttachmentUploadSerializer, parameters=(RETRY_AFTER,),
        )
    }

    def post(self, request):
        self.require_user(request)
        self.service.ensure_available()
        body = s.AttachmentUploadSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        kind = body.validated_data.get("kind") or self.default_kind
        if not kind:
            raise InvalidKind("")
        row = self.attachment_store().stage(request.user, kind, body.validated_data["file"])
        return Response(s.AttachmentSerializer(row, context=self.message_context(request, kind)).data, status=status.HTTP_201_CREATED)


class DictationView(ChatView):
    """One recording in, its text and language out. Nothing of it is stored. Mounted only with `urls(..., dictation=)`."""

    parser_classes = [MultiPartParser]
    dictation: Any = None  # `chat.dictation.Dictation`
    docs = {
        "POST": Doc(
            "dictation_create", "Write down a recording and say which language it is in",
            {200: s.DictationSerializer, **{(code, PROBLEM_MEDIA_TYPE): DictationProblemSerializer for code in (400, 401, 403, 429, 503)}},
            request=s.DictationUploadSerializer, parameters=(RETRY_AFTER,),
        )
    }

    def post(self, request):
        self.dictation.check_length(request.META.get("CONTENT_LENGTH"))  # before the body is read
        body = s.DictationUploadSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        given = body.validated_data
        with given["audio"] as upload:
            return Response(self.dictation.write_down(self.service, self.actor(request), upload, language=given.get("language", "")))


class AttachmentView(ChatView):
    """Take a file you have not sent yet off the tray."""

    docs = {"DELETE": Doc("attachments_destroy", "Remove an unsent file", {204: None, **problems(401, 404)})}

    def delete(self, request, attachment_id):
        self.require_user(request)
        self.attachment_store().destroy(request.user, attachment_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


class StatusView(ChatView):
    """`{"available": bool, "dictation": bool}`: can this chat answer the caller, and write down a recording, just now? Read by the widget when the chat opens; not in the schema, no client is
    generated for it. A 503 of the mount's `gate` says no as well."""

    schema = None
    dictation: Any = None

    def get(self, request):
        actor = self.actor(request)
        visitor = not (actor.is_user if isinstance(actor, ChatActor) else getattr(actor, "is_authenticated", False))
        kind = request.query_params.get("kind") or (self.public_kinds[0] if visitor and self.public_kinds else self.default_kind) or ""
        dictation = self.dictation is not None and self.dictation.works(self.service, visitor=visitor)
        return Response({"available": self.service.can_answer(kind, visitor=visitor), "dictation": dictation}, headers={"Cache-Control": "no-store"})


class AttachmentLimitsView(ChatView):
    """What a chat kind accepts as files."""

    docs = {
        "GET": Doc(
            "attachments_limits", "What files a chat accepts",
            {200: s.AttachmentLimitsSerializer, **problems(401)},
            parameters=(OpenApiParameter("kind", str, OpenApiParameter.QUERY, required=False, description="The chat kind; the host's default when left out."),),
        )
    }

    def get(self, request):
        kind = request.query_params.get("kind") or self.default_kind or ""
        try:
            policy = policy_of(kind) if self.service.attachment_store is not None else None
        except NotFound:
            policy = None
        if policy is None:
            return Response({"enabled": False, "kinds": [], "accept": [], "max_files": 0, "max_bytes": 0, "max_total_bytes": 0})
        return Response({
            "enabled": True, "kinds": sorted(policy.kinds), "accept": policy.accept_list(),
            "max_files": policy.max_files, "max_bytes": policy.max_bytes, "max_total_bytes": policy.max_total_bytes,
        })


class AttachmentContentView(ChatView):
    """The bytes of a file: its owner signed in, or anyone holding the short-lived link a thread read minted (an `<img>` cannot send a header)."""

    permission_classes = [AllowAny]
    docs = {
        "GET": Doc(
            "attachments_content", "Download an attached file",
            {(200, "application/octet-stream"): OpenApiTypes.BINARY, **problems(404)},
            parameters=(OpenApiParameter("t", str, OpenApiParameter.QUERY, required=False, description="The link token from the attachment's `url`."),),
        )
    }

    def get(self, request, attachment_id):
        store = self.attachment_store()
        token = request.query_params.get("t")
        row = None
        if token:
            found = store.model.objects.filter(pk=attachment_id).first()
            if found is not None:
                try:
                    ttl = policy_of(found.chat_kind).url_ttl_s
                except NotFound:
                    ttl = 0
                if ttl and store.check_token(token, found.pk, ttl) == str(found.owner_id):
                    row = found
        if row is None and request.user.is_authenticated:
            row = store.model.objects.for_owner(request.user).filter(pk=attachment_id).first()
        if row is None or row.status == "expired" or not row.file:
            raise NotFound(str(attachment_id))  # a stranger's file, a bad or expired token, a missing file and one whose bytes were deleted: one answer
        inline = is_inline(row.mime, row.media_kind)
        response = FileResponse(store.open(row), content_type=row.mime, as_attachment=not inline, filename=row.name)
        response["X-Content-Type-Options"] = "nosniff"
        response["Content-Security-Policy"] = "sandbox; default-src 'none'"
        response["Cache-Control"] = "private, max-age=300"
        return response


class VisitorView(ChatView):
    """A token for an anonymous visitor of a public chat. The widget keeps it for the tab and sends it as `X-Visitor-Token`."""

    docs = {
        "GET": Doc("visitor_access", "Whether anonymous chat is open for this visitor now", {200: s.VisitorAccessSerializer, **problems(404)}),
        "POST": Doc("visitor_create", "Get a visitor token for anonymous chat", {200: s.VisitorTokenSerializer, **problems(404, 429)}),
    }

    def get(self, request):
        """Read-only, for the widget when it opens: `open: false` means the next send would be `sign_in_required`, so the
        widget shows sign-in at once instead of after a refused message. Counts nothing; the send-time check stays the authority."""
        if self.visitors is None:
            raise NotFound("visitor")
        from django.utils import timezone

        reason = self.service.visitor_access(self.actor(request), timezone.now())
        response = Response({"open": reason is None, "reason": reason})
        response["Cache-Control"] = "private, no-store"
        return response

    def post(self, request):
        tokens = self.visitors
        if tokens is None:
            raise NotFound("visitor")
        for given in (visitor_tokens.token_of(request), visitor_tokens.cookie_token_of(request)):
            if given and tokens.verify(given):
                return self._answer(given, tokens)  # a reload keeps its conversation and its count
        if self.ip_of is not None:  # the host counts per IP: an unknown address gets no token (fail closed)
            ip = self.ip_of(request)
            if not ip or not tokens.may_issue(ip_key(ip)):
                raise QuotaExceeded("visitor tokens", retry_after=3600)
        return self._answer(tokens.issue(), tokens)

    def _answer(self, token: str, tokens) -> Response:
        response = Response({"token": token, "expires_in": tokens.max_age_s})
        response.set_cookie(
            visitor_tokens.COOKIE, token, max_age=tokens.max_age_s, httponly=True, samesite="Lax",
            secure=self.request.is_secure(), path=self.request.path.rsplit("visitor", 1)[0] or "/",
        )
        return response


class HandoffView(ChatView):
    """The `request_human` card's form: leave a contact for a person from the team. Mounted only with `urls(..., handoff=)`."""

    desk: Any = None  # `chat.handoff.HandoffDesk`
    docs = {
        "POST": Doc(
            "threads_handoff", "Leave a contact for a person from the team",
            {201: s.HandoffSerializer, 200: s.HandoffSerializer, **problems(400, 401, 404, 409, 429)},
            request=s.HandoffRequestSerializer,
        )
    }

    def post(self, request, thread_id):
        if self.desk is None:
            raise NotFound("handoff")
        # A desk of the project's own may have a `submit` without the keyword; only one with `on_stored` needs the request.
        more = {"request": request} if getattr(self.desk, "on_stored", None) is not None else {}
        row, created = self.desk.submit(self.service, self.actor(request), thread_id, request.data, **more)
        body = {"id": str(row.pk), "state": row.state, "created_at": row.created_at}
        return Response(s.HandoffSerializer(body).data, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)


class RequestView(ChatView):
    """Send on the `request_confirm` card: the text stored with the card goes to the project. Mounted only with `urls(..., requests=)`."""

    desk: Any = None  # `chat.request.RequestDesk`
    request_ip_of: Callable[[Any], str] | None = None
    docs = {
        "POST": Doc(
            "threads_request_send", "Send the request shown on a card",
            {200: s.RequestSentSerializer, **problems(400, 401, 404, 409, 429, 503)},
            request=s.RequestSendSerializer,
        )
    }

    def post(self, request, thread_id, request_id):
        if self.desk is None:
            raise NotFound("requests")
        # Contact attribution is separate from the chat actor and spend limits.
        ip_of = self.request_ip_of if self.request_ip_of is not None else self.ip_of
        ip = ip_of(request) if ip_of is not None else ""
        return Response(s.RequestSentSerializer(self.desk.send(self.service, self.actor(request), thread_id, request_id, request.data, ip=ip)).data)


class ClaimView(ChatView):
    """After sign-in: move the visitor's open conversation to your account. Once; the visitor token stops working."""

    docs = {"POST": Doc("threads_claim", "Keep the anonymous conversation after signing in", {200: s.ThreadSerializer, **problems(401, 404)})}

    def post(self, request, thread_id):
        tokens = self.visitors
        if tokens is None or not getattr(request.user, "is_authenticated", False):
            raise NotFound(str(thread_id))
        key = tokens.verify(visitor_tokens.token_of(request))
        if not key:
            raise NotFound(str(thread_id))
        thread = self.service.claim(request.user, ChatActor(visitor=key), thread_id)
        tokens.revoke(key)
        response = Response(s.ThreadSerializer(thread).data)
        response.delete_cookie(visitor_tokens.COOKIE, path=request.path.split("threads/", 1)[0] or "/")
        return response
