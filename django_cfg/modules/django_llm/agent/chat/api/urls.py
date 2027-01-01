"""`urls(service, ...)`: the whole chat contract as URL patterns.

    # urls.py of the host
    from django.urls import include, path
    from django_cfg.modules.django_llm.agent.chat.api import urls as chat_urls

    urlpatterns = [path("apix/assistant/", include((chat_urls(service, operation_id_prefix="assistant", tag="assistant"), "assistant")))]

Routes (trailing slash on by default; `trailing_slash=False` for hosts whose client calls them bare):

    GET  threads            POST threads            GET threads/<uuid>            POST threads/<uuid>/messages
    GET  threads/<uuid>/messages/<uuid>/stream?after=&text_offset=   (follow a running answer: a second tab, a reconnect)
    POST threads/<uuid>/messages/<uuid>/cancel                       (stop a running answer: 202 cancelling, or 200 with its status)
    POST threads/<uuid>/messages/<uuid>/parts/<n>/ack      (the browser's verdict on a ui payload)
    POST attachments (multipart)    DELETE attachments/<uuid>    GET attachments/<uuid>/content    GET attachments/limits
        (404 for a host whose Message has no `attachments` table; a kind with no `ChatKind.attachments` policy takes no file)
    GET  search?q=          (only when `search=` is passed)
    POST visitor            POST threads/<uuid>/claim        (only when `visitors=` is passed: a public mount)
    POST threads/<uuid>/handoff     (only when `handoff=` is passed: the `request_human` card's contact form)
    POST dictation (multipart)      (only when `dictation=` is passed: a recording in, its text and language out)
    POST threads/<uuid>/requests/<uuid>     (only when `requests=` is passed: Send on the `request_confirm` card)
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from typing import Any

from django.urls import URLPattern, path
from rest_framework.permissions import AllowAny, IsAuthenticated

from django_cfg.modules.django_llm.agent.chat.api import views
from django_cfg.modules.django_llm.agent.chat.dictation import Dictation
from django_cfg.modules.django_llm.agent.chat.service import ChatService


def urls(
    service: ChatService,
    *,
    operation_id_prefix: str,
    tag: str,
    trailing_slash: bool = True,
    default_kind: str | None = None,
    throttle_classes: Sequence[type] = (),
    send_throttle_classes: Sequence[type] | None = None,
    authentication_classes: Sequence[type] | None = None,
    permission_classes: Sequence[type] | None = None,
    gate: Callable[[Any], None] | None = None,
    search: Callable[..., list] | None = None,
    actor_of: Callable[[Any], Any] | None = None,
    visitors: Any = None,
    ip_of: Callable[[Any], str] | None = None,
    public_kinds: Sequence[str] | None = None,
    handoff: Any = None,
    requests: Any = None,
    request_ip_of: Callable[[Any], str] | None = None,
    dictation: Any = None,
) -> list[URLPattern]:
    """URL patterns for the chat API over `service`.

    `operation_id_prefix` and `tag` name the operations in the OpenAPI schema (`<prefix>_threads_list` ...), so a host keeps the
    names its generated client already uses. `throttle_classes` guard every route, `send_throttle_classes` (default: the same) the
    stream route alone. `authentication_classes` defaults to the project's DRF settings; `permission_classes` defaults to `IsAuthenticated`. `default_kind`
    lets "new chat" omit `kind`. `gate(request)` runs after authentication and throttles on every route: raise
    `ServiceUnavailable` for a kill switch or a spent budget (503) or any chat error. `search(user, query, *, kind, limit)` mounts
    `GET search` (cross-thread search by meaning, `chat.vectors`); without it the route does not exist. `actor_of(request)` returns the
    actor every route passes to the service (default: `ChatActor.of(request.user)`); the ready app uses it to fix the site per request.
    `visitors` (a `chat.visitors.VisitorTokens`) makes the mount public: anonymous visitors chat with a token (`POST visitor`, then
    `X-Visitor-Token`), may start only `public_kinds`, have no list and no files, and are told `sign_in_required` (401) when their
    allowance runs out; `POST threads/<id>/claim` moves a visitor's thread to the signed-in user. The default permission becomes
    `AllowAny` (an actor that is nobody reads 404 or `sign_in_required`). `ip_of(request)` gives the client address for per-IP counters.
    `handoff` (a `chat.handoff.HandoffDesk`) mounts `POST threads/<id>/handoff`, the `request_human` card's contact form.
    `dictation` (True, or a `chat.dictation.Dictation` with numbers of your own) mounts `POST dictation`: a recording in, its text and language out.
    `requests` (a `chat.request.RequestDesk`) mounts `POST threads/<id>/requests/<request id>`, Send on the `request_confirm` card.
    `request_ip_of` overrides `ip_of` for the submitted card only. It does not select a chat actor or a visitor token.
    """
    common: dict[str, Any] = {
        "service": service,
        "operation_id_prefix": operation_id_prefix,
        "tag": tag,
        "default_kind": default_kind,
        "gate": gate,
        "actor_of": actor_of,
        "visitors": visitors,
        "ip_of": ip_of,
        "public_kinds": tuple(public_kinds) if public_kinds is not None else None,
    }
    if authentication_classes is not None:
        common["authentication_classes"] = list(authentication_classes)
    # A chat thread is its owner's data: closed unless the host says otherwise. The project's DRF default is often AllowAny
    # (several projects both let anonymous callers in until they passed this by hand).
    common["permission_classes"] = list(permission_classes) if permission_classes is not None else ([AllowAny] if visitors is not None else [IsAuthenticated])
    reading = {**common, "throttle_classes": list(throttle_classes)}
    sending = {**common, "throttle_classes": list(throttle_classes if send_throttle_classes is None else send_throttle_classes)}
    end = "/" if trailing_slash else ""
    desk = Dictation() if dictation is True else dictation or None
    routes = [
        path(f"status{end}", views.StatusView.as_view(**reading, dictation=desk), name="status"),
        path(f"threads{end}", views.ThreadsView.as_view(**reading), name="threads"),
        path(f"threads/<uuid:thread_id>{end}", views.ThreadView.as_view(**reading), name="thread"),
        path(f"threads/<uuid:thread_id>/messages{end}", views.MessagesView.as_view(**sending), name="messages"),
        path(f"threads/<uuid:thread_id>/messages/<uuid:message_id>/stream{end}", views.MessageStreamView.as_view(**reading), name="message-stream"),
        path(f"threads/<uuid:thread_id>/messages/<uuid:message_id>/cancel{end}", views.MessageCancelView.as_view(**reading), name="message-cancel"),
        path(f"threads/<uuid:thread_id>/messages/<uuid:message_id>/parts/<int:index>/ack{end}", views.PartAckView.as_view(**reading), name="part-ack"),
    ]
    if service.attachment_model is not None:  # a host without the table keeps its routes byte for byte
        routes += [
            path(f"attachments{end}", views.AttachmentsView.as_view(**sending), name="attachments"),
            path(f"attachments/limits{end}", views.AttachmentLimitsView.as_view(**reading), name="attachment-limits"),
            path(f"attachments/<uuid:attachment_id>{end}", views.AttachmentView.as_view(**reading), name="attachment"),
            path(f"attachments/<uuid:attachment_id>/content{end}", views.AttachmentContentView.as_view(**{**reading, "permission_classes": [AllowAny]}), name="attachment-content"),
        ]
    if visitors is not None:
        routes += [
            path(f"visitor{end}", views.VisitorView.as_view(**{**sending, "permission_classes": [AllowAny]}), name="visitor"),
            path(f"threads/<uuid:thread_id>/claim{end}", views.ClaimView.as_view(**reading), name="thread-claim"),
        ]
    if handoff is not None:
        routes.append(path(f"threads/<uuid:thread_id>/handoff{end}", views.HandoffView.as_view(**sending, desk=handoff), name="thread-handoff"))
    if requests is not None:
        send_card = views.RequestView.as_view(**sending, desk=requests, request_ip_of=request_ip_of)
        routes.append(path(f"threads/<uuid:thread_id>/requests/<uuid:request_id>{end}", send_card, name="thread-request"))
    if desk is not None:
        routes.append(path(f"dictation{end}", views.DictationView.as_view(**sending, dictation=desk), name="dictation"))
    if search is not None:
        routes.append(path(f"search{end}", views.SearchView.as_view(**reading, search=search), name="search"))
    return routes
