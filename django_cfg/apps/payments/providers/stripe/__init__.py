"""Stripe, the default payer. The SDK is imported only when a call is made."""

from .payer import StripePayer

__all__ = ["StripePayer"]
