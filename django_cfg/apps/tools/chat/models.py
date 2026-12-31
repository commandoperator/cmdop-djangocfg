"""The concrete chat tables of the ready app. Hosts that already have a chat keep their own and never install this app."""

from django.conf import settings
from django.db import models
from django.db.models import Q

from django_cfg.modules.django_llm.agent.chat.actor import VISITOR_KEY_LENGTH

from django_cfg.modules.django_llm.agent.chat.handoff import AbstractHandoff
from django_cfg.modules.django_llm.agent.chat.models import AbstractAttachment, AbstractMessage, AbstractThread
from django_cfg.modules.django_llm.agent.chat.vectors.models import AbstractChatChunk

from .spend_models import ChatSpendAllocation, ChatSpendReservation  # noqa: F401 - ready-app model exports


class Thread(AbstractThread):
    """A signed-in user's thread (`owner`) or, on a public mount, an anonymous visitor's (`visitor`, an HMAC of their token, never
    the token). Exactly one of the two is set; a visitor's thread moves to a user only through an explicit claim."""

    owner = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.CASCADE, related_name="cfg_chat_threads")
    visitor = models.CharField(max_length=VISITOR_KEY_LENGTH, blank=True, default="", db_default="", help_text="HMAC of the visitor token (ChatActor.for_visitor); empty for a user's thread.")
    site = models.CharField(max_length=64, blank=True, default="", db_default="", help_text="Key of the site it was begun on (ChatConfig.scope_threads_by_site); empty: none, shown on every site.")
    public_id = models.CharField(max_length=32, blank=True, default="", db_default="", help_text="Random name of the conversation outside this site (a lead's visit names it so); made when it is first told.")
    claimed_at = models.DateTimeField(null=True, blank=True, help_text="When a visitor's thread moved to its user; messages before it never count against the user's cap.")

    class Meta(AbstractThread.Meta):
        db_table = "cfg_chat_thread"
        indexes = [
            models.Index(fields=["owner", "-updated_at"], name="cfg_chat_thread_owner_idx"),
            models.Index(fields=["visitor", "-updated_at"], name="cfg_chat_thread_visitor_idx", condition=~Q(visitor="")),
        ]
        constraints = [
            models.CheckConstraint(
                condition=(Q(owner__isnull=False) & Q(visitor="")) | (Q(owner__isnull=True) & ~Q(visitor="")),
                name="cfg_chat_thread_one_actor",
            ),
        ]


class Message(AbstractMessage):
    thread = models.ForeignKey(Thread, on_delete=models.CASCADE, related_name="messages")  # the name is the contract

    class Meta(AbstractMessage.Meta):
        db_table = "cfg_chat_message"
        indexes = [models.Index(fields=["thread", "-seq"], name="cfg_chat_msg_thread_seq_idx")]


class Attachment(AbstractAttachment):
    """A file on a user message (`ChatConfig.attachments`). Unused and empty while the switch is off."""

    message = models.ForeignKey(Message, null=True, blank=True, on_delete=models.CASCADE, related_name="attachments")  # the name is the contract

    class Meta(AbstractAttachment.Meta):
        db_table = "cfg_chat_attachment"


class ThreadChunk(AbstractChatChunk):
    """Optional vectors (`ChatConfig.vectors`): one row per run of 10-20 messages. Empty and unused while the switch is off."""

    thread = models.ForeignKey(Thread, on_delete=models.CASCADE, related_name="chunks")

    class Meta(AbstractChatChunk.Meta):
        db_table = "cfg_chat_thread_chunk"


class Handoff(AbstractHandoff):
    """A request for a person (`ChatConfig.handoff`). One per card shown; pruning the thread keeps the request (`SET_NULL`)."""

    class Note(models.TextChoices):
        NONE = "", "not requested"
        PENDING = "pending", "waiting"
        SENT = "sent", "sent"
        FAILED = "failed", "NOT SENT"

    thread = models.ForeignKey(Thread, null=True, blank=True, on_delete=models.SET_NULL, related_name="handoffs")
    telegram_note = models.CharField(
        max_length=8, choices=Note.choices, blank=True, default=Note.NONE, db_default="",
        help_text="Delivery of the Telegram note (`handoff.telegram`): sent only after Telegram accepted it.",
    )
    email_note = models.CharField(
        max_length=8, choices=Note.choices, blank=True, default=Note.NONE, db_default="",
        help_text="Delivery of the email (`handoff.email`): sent only after the mail server accepted it.",
    )
    lead_note = models.CharField(
        max_length=8, choices=Note.choices, blank=True, default=Note.NONE, db_default="",
        help_text="The CRM (`handoff.to_receiver`): sent when the lead delivery has it, which then repeats until the CRM answers.",
    )

    class Meta(AbstractHandoff.Meta):
        db_table = "cfg_chat_handoff"
        indexes = [
            models.Index(fields=["visitor", "created_at"], name="cfg_chat_handoff_visitor_idx"),
            models.Index(fields=["ip_key", "created_at"], name="cfg_chat_handoff_ip_idx"),
        ]
