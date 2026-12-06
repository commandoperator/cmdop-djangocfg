"""Signals emitted by the Notion outbox."""

from django.dispatch import Signal

# sender=NotionOutbox, row_id=<primary key>, using=<write database alias>
notion_outbox_dead = Signal()
