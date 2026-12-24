"""The one way to Stripe: our key, our egress, a short timeout, and errors in our words."""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from django_cfg.core import egress

from ...config import get_payments_config
from ...contract import PayerError, PayerNotConfigured


def key() -> str:
    found = get_payments_config().stripe.secret_key.get_secret_value()
    if not found:
        raise PayerNotConfigured("STRIPE__SECRET_KEY is empty")
    return found


def plain(obj: Any) -> dict:
    """A Stripe object as nested dicts: since stripe-python 15 it is no dict and has no `.get`."""
    return obj if isinstance(obj, dict) else obj.to_dict()


@contextmanager
def stripe_api() -> Iterator[Any]:
    """Stripe's `v1` services. Only `PayerError` leaves this block."""
    try:
        import stripe
    except ImportError as exc:
        raise PayerNotConfigured("the Stripe SDK is missing: pip install 'django-cfg[payments]'") from exc

    session = egress.requests_session(url="https://api.stripe.com/")
    client = stripe.StripeClient(
        key(), max_network_retries=1,
        http_client=stripe.RequestsClient(timeout=get_payments_config().stripe.timeout, session=session),
    )
    try:
        yield client.v1
    except stripe.StripeError as exc:
        # The code and the request id lead to the answer in Stripe's dashboard. Its text may repeat what we sent, and a
        # logged traceback would print it: hence `from None`.
        code, param = exc.code or "", getattr(exc, "param", None) or ""
        detail = ", ".join(str(part) for part in (code or exc.http_status or "no answer", param) if part)
        raise PayerError(f"Stripe: {type(exc).__name__} ({detail}; request {exc.request_id or '-'})", code=code, param=param) from None
    finally:
        session.close()


def is_missing(error: PayerError) -> bool:
    return error.code == "resource_missing"


def is_missing_customer(error: PayerError) -> bool:
    """The customer was deleted in Stripe's dashboard."""
    return is_missing(error) and error.param == "customer"
