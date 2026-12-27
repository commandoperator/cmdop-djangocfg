"""
Auto-configuring Email Service for django_cfg.

This email service automatically configures itself based on the DjangoConfig instance
without requiring manual parameter passing.
"""

from ...apps.system.mailer.services.delivery_log import mail_result
from .service import DjangoEmailService
from .utils import (
    get_admin_emails,
    send_admin_email,
    send_admin_notification,
    send_email,
)

__all__ = [
    "DjangoEmailService",
    "mail_result",
    "send_email",
    "get_admin_emails",
    "send_admin_email",
    "send_admin_notification",
]
