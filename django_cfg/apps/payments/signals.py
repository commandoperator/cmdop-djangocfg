"""Sent after the commit, for letters and numbers. What an owner gets is given in the `PaymentsHandler`, not here."""

from django.dispatch import Signal

#: kwargs: subscription, previous_status ("" for a new one)
subscription_changed = Signal()
#: kwargs: payment, previous_status
payment_changed = Signal()

__all__ = ["payment_changed", "subscription_changed"]
