"""Wire shapes of the JSON half of the chat API. Allow-lists (`Serializer`, never `ModelSerializer`): a new column on the
host's table reaches no client until it is added here. The vocabulary (`thread_id`, `client_id`, `parts`) is the one the
SSE frames and the widget's stored parts carry."""

from __future__ import annotations

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from django_cfg.modules.django_llm.agent.chat import kind as kinds
from django_cfg.modules.django_llm.agent.chat.models import choices
from django_cfg.modules.django_llm.agent.chat.turn import ErrorCode, Role, Status
from django_cfg.modules.django_llm.features.transcribe.languages import two_letters
from django_cfg.modules.django_llm.agent.web.stored import read_a_page
from django_cfg.modules.django_llm.agent.trace import DocStatus, Redaction, StepKind, StepStatus, ToolRole, TraceErrorCode, shape_doc


class AckSerializer(serializers.Serializer):
    """What the browser told the server about a part: it was applied, or refused and why."""

    class Meta:
        ref_name = "ChatPartAck"

    applied = serializers.BooleanField()
    reason = serializers.CharField(allow_blank=True, required=False, max_length=200, default="", help_text="Why it was refused (a short code of the client's); empty when applied.")


class CancelSerializer(serializers.Serializer):
    """The state of an answer after a cancel request."""

    class Meta:
        ref_name = "ChatCancel"

    status = serializers.ChoiceField(
        choices=["cancelling", *[v for v in Status._value2member_map_ if v != Status.RUNNING]],
        help_text="`cancelling`: the request is made and the run ends within a moment (read the message for `cancelled`). Otherwise the answer had already ended and this is its status.",
    )


class PartSerializer(serializers.Serializer):
    """A structured part of an answer, by the same `kind` a live `ui_payload` carries."""

    class Meta:
        ref_name = "ChatPart"

    kind = serializers.CharField()
    data = serializers.JSONField()
    text_offset = serializers.IntegerField(required=False, help_text="How much of `text` stood before the part (a JS `string.length`). Absent: the part follows the text.")
    ack = AckSerializer(required=False, help_text="Present once the browser reported the part (`POST .../parts/<n>/ack`).")


class StepErrorSerializer(serializers.Serializer):
    class Meta:
        ref_name = "ChatTraceStepError"

    code = serializers.ChoiceField(choices=[c.value for c in TraceErrorCode], help_text="The closed vocabulary; see `trace/step.py`.")
    retryable = serializers.BooleanField()


class StepResultSerializer(serializers.Serializer):
    class Meta:
        ref_name = "ChatTraceStepResult"

    preview = serializers.CharField(allow_blank=True, help_text="At most 500 characters, redacted; empty when the tool declares no result view.")
    size = serializers.IntegerField(help_text="Characters of the whole result.")
    truncated = serializers.BooleanField()


class StepTokensSerializer(serializers.Serializer):
    class Meta:
        ref_name = "ChatTraceStepTokens"

    input = serializers.IntegerField(required=False, allow_null=True)
    output = serializers.IntegerField(required=False, allow_null=True)
    reasoning = serializers.IntegerField(required=False, allow_null=True)
    cached = serializers.IntegerField(required=False, allow_null=True)


class StepRefSerializer(serializers.Serializer):
    class Meta:
        ref_name = "ChatTraceStepRef"

    kind = serializers.CharField()
    id = serializers.CharField()
    title = serializers.CharField(required=False, allow_null=True)


class StepPlaceSerializer(serializers.Serializer):
    """Where a step goes. A site is its host and nothing more."""

    class Meta:
        ref_name = "ChatTraceStepPlace"

    kind = serializers.CharField(help_text="`search`, `site`, `document`; draw a kind you do not know by the step's `role`.")
    name = serializers.CharField(required=False)
    partial = serializers.BooleanField(required=False, help_text="Present (true) when only a part of it was read.")


class TraceStepSerializer(serializers.Serializer):
    """TraceStep v1 as sent: already redacted at the kind's `trace_level`. Optional keys are absent, never null."""

    class Meta:
        ref_name = "ChatTraceStep"

    v = serializers.IntegerField(help_text="Schema version (`SCHEMA_VERSION`); a reader ignores keys it does not know.")
    trace_id = serializers.CharField()
    step_id = serializers.CharField(help_text="`s<n>`, unique in the trace; a later frame with the same id replaces the earlier.")
    seq = serializers.IntegerField(help_text="Gap-free, in order of start.")
    parent_id = serializers.CharField(required=False, help_text="A tool's model step; a reasoning step's model step.")
    kind = serializers.ChoiceField(choices=[k.value for k in StepKind])
    status = serializers.ChoiceField(choices=[k.value for k in StepStatus])
    name = serializers.CharField(allow_blank=True, help_text="The tool name or the model slug; empty where the server keeps it to itself.")
    role = serializers.ChoiceField(choices=[k.value for k in ToolRole], required=False, help_text="Tool steps only.")
    label = serializers.CharField(allow_blank=True)
    summary = serializers.CharField(allow_blank=True)
    place = StepPlaceSerializer(required=False)
    text_offset = serializers.IntegerField(required=False, help_text="How much of the answer's text stood before the step, in UTF-16 code units (a JavaScript `string.length`).")
    started_ms = serializers.IntegerField(help_text="Milliseconds since the trace began.")
    duration_ms = serializers.IntegerField(required=False)
    args = serializers.JSONField(required=False, help_text="A redacted view of the arguments; present only when the tool declared one (level 2) or at level 3.")
    args_size = serializers.IntegerField(required=False)
    result = StepResultSerializer(required=False)
    redaction = serializers.ChoiceField(choices=[k.value for k in Redaction], help_text="`omitted` when no detail leaves the server; an unknown value must be read as `omitted`.")
    error = StepErrorSerializer(required=False)
    purpose = serializers.CharField(required=False)
    query = serializers.CharField(required=False)
    tokens = StepTokensSerializer(required=False)
    cost_usd = serializers.FloatField(required=False)
    refs = StepRefSerializer(many=True)


class TraceSerializer(serializers.Serializer):
    """How an answer was reached: the header and its steps (TraceDoc v1)."""

    class Meta:
        ref_name = "ChatTrace"

    v = serializers.IntegerField()
    trace_id = serializers.CharField()
    level = serializers.IntegerField(help_text="Detail the steps carry: 1 labels and codes, 2 plus views the tools declared, 3 admin.")
    started_at = serializers.CharField()
    status = serializers.ChoiceField(choices=[k.value for k in DocStatus])
    model = serializers.CharField(allow_blank=True)
    steps_count = serializers.IntegerField(help_text="Steps recorded, including any a cap dropped.")
    truncated = serializers.BooleanField(help_text="A cap dropped steps, refs or bytes.")
    guided_by = serializers.CharField(required=False)
    steps = TraceStepSerializer(many=True)


class AttachmentSerializer(serializers.Serializer):
    """A file on a message. `url` is minted fresh on every read and expires: refetch the thread for a new one, never store it."""

    class Meta:
        ref_name = "ChatAttachment"

    id = serializers.UUIDField()
    name = serializers.CharField(help_text="The user's file name: a label, never a path.")
    mime = serializers.CharField(help_text="Sniffed from the bytes on upload, not the client's claim.")
    size = serializers.IntegerField()
    kind = serializers.CharField(source="media_kind", help_text="image | audio | video | text | document.")
    url = serializers.SerializerMethodField(help_text="Where the browser may fetch the bytes; short-lived.")
    expired = serializers.SerializerMethodField(help_text="True once the file was deleted by the kind's retention: `url` is empty, the chat remembers its name and what was read from it.")
    created_at = serializers.DateTimeField()

    def get_expired(self, obj) -> bool:
        return obj.status == "expired"

    def get_url(self, obj) -> str:
        if obj.status == "expired":
            return ""
        make = self.context.get("attachment_url")
        return make(obj) if make is not None else ""


class AttachmentRefSerializer(serializers.Serializer):
    """A file named on send. Only the id is read: the server knows the rest, a client's url or size is never believed."""

    class Meta:
        ref_name = "ChatAttachmentRef"

    id = serializers.UUIDField()


class AttachmentUploadSerializer(serializers.Serializer):
    """Multipart body of an upload."""

    class Meta:
        ref_name = "ChatAttachmentUpload"

    file = serializers.FileField(help_text="The file. Its type is decided from its bytes.")
    kind = serializers.CharField(max_length=40, required=False, help_text="The chat kind the file is for; may be left out where the host named a default kind.")


class AttachmentLimitsSerializer(serializers.Serializer):
    """What a chat kind accepts as files, for the picker and the tray."""

    class Meta:
        ref_name = "ChatAttachmentLimits"

    enabled = serializers.BooleanField(help_text="False: this kind takes no files; show no attach control.")
    kinds = serializers.ListField(child=serializers.CharField())
    accept = serializers.ListField(child=serializers.CharField(), help_text="Mime types for the file picker.")
    max_files = serializers.IntegerField()
    max_bytes = serializers.IntegerField(help_text="Per file.")
    max_total_bytes = serializers.IntegerField(help_text="Per message.")


class MessageSerializer(serializers.Serializer):
    """Give the serializer `context={"kind": thread.kind}` so the trace is read at the kind's `trace_level`; `"steps": True` when the client asked for
    the steps of a kind that records them quietly."""

    class Meta:
        ref_name = "ChatMessage"

    id = serializers.UUIDField()
    seq = serializers.IntegerField()
    role = serializers.ChoiceField(choices=choices(Role))
    text = serializers.CharField(allow_blank=True)
    status = serializers.ChoiceField(choices=choices(Status))
    error_code = serializers.ChoiceField(choices=choices(ErrorCode), allow_blank=True)
    parts = PartSerializer(many=True)
    trace = serializers.SerializerMethodField(help_text="How the answer was reached (TraceDoc v1); null for a user message, a kind that records none, an answer recorded without one, or a chat that records quietly (`ChatKind.steps`) and was not asked with `?steps=1`.")
    untrusted_content = serializers.BooleanField(default=False, help_text="True when a web page was read for this answer or an earlier one of the chat: show it as a stranger's words (no titles looked up for its links, a labelled link names its host).")
    attachments = serializers.SerializerMethodField(help_text="Files of a user message, with fresh short-lived urls; empty otherwise.")
    created_at = serializers.DateTimeField()

    @extend_schema_field(AttachmentSerializer(many=True))
    def get_attachments(self, obj) -> list[dict]:
        rows = getattr(obj, "attached", None)
        return AttachmentSerializer(rows or [], many=True, context=self.context).data

    @extend_schema_field(TraceSerializer(allow_null=True))
    def get_trace(self, obj) -> dict | None:
        if obj.role != Role.ASSISTANT.value:
            return None
        try:
            kind = kinds.get(self.context.get("kind", ""))
        except kinds.UnknownKind:
            return None  # fail closed: a kind this process does not know shows no trace
        if kind.shows_steps and not self.context.get("steps"):
            return None  # recorded quietly: only for a client that asked
        doc = getattr(obj, "trace", None)
        if kind.shows_steps and (doc or {}).get("guided_by"):
            return None  # recorded while the kind had a level of its own: it names the tools
        return shape_doc(doc, kind.recorded_level)

    def to_representation(self, instance):
        return {**super().to_representation(instance), "untrusted_content": instance.role == Role.ASSISTANT.value and read_a_page(instance.tool_calls)}


class ThreadSerializer(serializers.Serializer):
    class Meta:
        ref_name = "ChatThread"

    id = serializers.UUIDField()
    kind = serializers.CharField()
    title = serializers.CharField(allow_blank=True)
    context = serializers.JSONField()
    created_at = serializers.DateTimeField()
    updated_at = serializers.DateTimeField()

    def to_representation(self, instance):
        """The kind's `private_context` keys (e.g. a whole document) stay on the server."""
        data = super().to_representation(instance)
        try:
            hidden = kinds.get(instance.kind).private_context
        except kinds.UnknownKind:
            hidden = frozenset()
        data["context"] = {k: v for k, v in (data["context"] or {}).items() if k not in hidden}
        return data


class ThreadListItemSerializer(ThreadSerializer):
    class Meta:
        ref_name = "ChatThreadListItem"

    message_count = serializers.IntegerField()
    last_message_at = serializers.DateTimeField(allow_null=True)


class ThreadDetailSerializer(ThreadSerializer):
    class Meta:
        ref_name = "ChatThreadDetail"

    messages = MessageSerializer(many=True)


class NewThreadSerializer(serializers.Serializer):
    class Meta:
        ref_name = "ChatNewThread"

    kind = serializers.CharField(max_length=40, required=False, help_text="A chat kind the server knows. May be left out only where the host named a default kind.")
    title = serializers.CharField(max_length=200, required=False, allow_blank=True)
    context = serializers.JSONField(required=False, help_text="The kind's context for this thread; the kind validates it.")


class SendSerializer(serializers.Serializer):
    class Meta:
        ref_name = "ChatSend"

    text = serializers.CharField(trim_whitespace=False, allow_blank=True, max_length=100_000, help_text="The user's message (the policy's `max_text_chars` applies). May be empty only when the context carries a key the kind lists in `empty_text_with` (a hidden feedback turn); any other empty text is refused as `invalid` / `empty`.")
    client_id = serializers.UUIDField(required=False, allow_null=True, help_text="Client-made id: a resend is answered from storage, not asked twice.")
    context = serializers.DictField(required=False, help_text="What the host says about this turn only; the kind validates it.")
    attachments = AttachmentRefSerializer(many=True, required=False, help_text="Files uploaded earlier (`attachments_create`), by id. Empty text is allowed when at least one is sent.")


class SearchHitSerializer(serializers.Serializer):
    """A run of consecutive messages of one of your chats that is close in meaning to the query, in any language."""

    class Meta:
        ref_name = "ChatSearchHit"

    thread_id = serializers.UUIDField()
    title = serializers.CharField(allow_blank=True)
    kind = serializers.CharField()
    first_seq = serializers.IntegerField()
    last_seq = serializers.IntegerField()
    score = serializers.FloatField(help_text="Cosine similarity, 0..1; only comparable within one response.")
    snippet = serializers.CharField(allow_blank=True)


class HandoffRequestSerializer(serializers.Serializer):
    """The contact form of the `request_human` card. At least `email` or `phone`; `consent` must be true for the shown version."""

    name = serializers.CharField(required=False, max_length=120, allow_blank=True)
    email = serializers.CharField(required=False, max_length=254, allow_blank=True)
    phone = serializers.CharField(required=False, max_length=32, allow_blank=True)
    note = serializers.CharField(required=False, max_length=1000, allow_blank=True)
    consent = serializers.BooleanField()
    consent_version = serializers.CharField(max_length=40)
    consent_language = serializers.CharField(required=False, allow_blank=True, max_length=16, help_text="Which of the card's consent `texts` was shown.")
    page = serializers.CharField(required=False, allow_blank=True, max_length=300, help_text="Path of the page the form was sent from.")


class HandoffSerializer(serializers.Serializer):
    """A stored request for a person. Never echoes the contact."""

    id = serializers.UUIDField()
    state = serializers.CharField()
    created_at = serializers.DateTimeField()


class RequestContactSerializer(serializers.Serializer):
    """Only what the person typed on the card; the rest comes from the account."""

    class Meta:
        ref_name = "ChatRequestContact"

    name = serializers.CharField(required=False, max_length=120, allow_blank=True)
    email = serializers.CharField(required=False, max_length=254, allow_blank=True)
    phone = serializers.CharField(required=False, max_length=32, allow_blank=True)


class RequestSendSerializer(serializers.Serializer):
    """The press of Send. The text is not here: the server sends the one stored with the card."""

    class Meta:
        ref_name = "ChatRequestSend"

    contact = RequestContactSerializer(required=False)
    consent = serializers.BooleanField(required=False, help_text="True when the card shows a consent text.")
    consent_version = serializers.CharField(required=False, max_length=40)
    language = serializers.CharField(required=False, allow_blank=True, max_length=16)
    page = serializers.CharField(required=False, allow_blank=True, max_length=300, help_text="Path of the page it was sent from.")


class RequestSentSerializer(serializers.Serializer):
    class Meta:
        ref_name = "ChatRequestSent"

    state = serializers.ChoiceField(choices=["sent", "refused", "later"], help_text="`later`: not now, the card stays open.")
    reference = serializers.CharField(required=False, help_text="What the project calls the request.")
    reason = serializers.CharField(required=False, help_text="Why the project refused it, for the person.")


class DictationUploadSerializer(serializers.Serializer):
    class Meta:
        ref_name = "ChatDictationUpload"

    audio = serializers.FileField(allow_empty_file=True, help_text="One recording: `audio/webm`, `audio/mp4`, `audio/ogg` or `audio/wav`, at most 60 s and 10 MB.")
    language = serializers.CharField(required=False, allow_blank=True, help_text="ISO 639-1: write it down in this language.")

    def validate_language(self, value: str) -> str:
        code = two_letters(value)
        if value and not code:
            raise serializers.ValidationError("Not an ISO 639-1 code.")
        return code


class DictationSerializer(serializers.Serializer):
    class Meta:
        ref_name = "ChatDictation"

    text = serializers.CharField()
    language = serializers.CharField(allow_null=True, help_text="ISO 639-1, lower case; null when the language was not recognised.")
    sure = serializers.BooleanField(help_text="False: use the text, do not keep the language.")


class VisitorAccessSerializer(serializers.Serializer):
    class Meta:
        ref_name = "ChatVisitorAccess"

    open = serializers.BooleanField(help_text="False: this visitor's next send would be refused with `sign_in_required`; show sign-in now.")
    reason = serializers.CharField(allow_null=True, help_text="Why it is closed: `visitor_budget` (the visitors' share of the day is spent), `ip`, or a cap's detail; null when open.")


class VisitorTokenSerializer(serializers.Serializer):
    class Meta:
        ref_name = "ChatVisitorToken"

    token = serializers.CharField(help_text="Send it as `X-Visitor-Token` on every chat request of this tab.")
    expires_in = serializers.IntegerField(help_text="Seconds the token works.")
