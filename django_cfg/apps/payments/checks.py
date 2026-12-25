"""System checks for payments.

django_cfg.E070  PaymentsConfig.handler cannot be imported, or is no PaymentsHandler: people would pay and get nothing.
django_cfg.E071  The project's name gives no mark for objects at the payer: our own payments would not be recognised.
django_cfg.E073  A Stripe key or webhook secret that cannot be one, such as a secret pasted twice: every event would be refused.
django_cfg.W071  No handler: payments are recorded, and nobody gets anything for them.
django_cfg.W072  Live Stripe key with grant_environment="sandbox", or a test key with "live": nothing paid here counts.
"""

from __future__ import annotations

from django.core.checks import Error, Warning, register
from django.core.exceptions import ImproperlyConfigured


@register()
def check_payments(app_configs, **kwargs):
    from .config import get_handler, get_installation, get_payments_config
    from .handler import PaymentsHandler

    try:
        config = get_payments_config()
    except ImproperlyConfigured:  # installed without PaymentsConfig: another config is active, as in a test
        return []
    problems = []
    if not config.handler:
        problems.append(Warning(
            "payments has no handler: what is paid is recorded, and nobody gets anything for it.",
            hint='Write a PaymentsHandler and name it: PaymentsConfig(handler="apps.billing.payments.Billing").',
            id="django_cfg.W071",
        ))
    else:
        try:
            usable = isinstance(get_handler(), PaymentsHandler)
            detail = "it is not a PaymentsHandler"
        except Exception as exc:  # noqa: BLE001  any failure here would be a failure at the first payment
            usable, detail = False, f"{type(exc).__name__}: {exc}"
        if not usable:
            problems.append(Error(
                f"payments.handler {config.handler!r} cannot be used: {detail}.",
                hint="Name a subclass of django_cfg.apps.payments.handler.PaymentsHandler that needs no arguments.",
                id="django_cfg.E070",
            ))
    try:
        get_installation()
    except ImproperlyConfigured as exc:
        problems.append(Error(
            str(exc), hint='A short name in Latin letters: PaymentsConfig(installation="my-shop"). Never change it later.', id="django_cfg.E071",
        ))
    if config.default_provider == "stripe":
        for problem in config.stripe.malformed():
            problems.append(Error(
                f"Stripe: {problem}.",
                hint="Copy it once more from Stripe's dashboard; several webhook secrets are separated by commas.",
                id="django_cfg.E073",
            ))
    key = config.stripe.secret_key.get_secret_value()
    if config.default_provider == "stripe" and key:
        found = "live" if key.startswith(("sk_live_", "rk_live_")) else "sandbox"
        if found != config.grant_environment:
            problems.append(Warning(
                f"The Stripe key is {found}, but payments.grant_environment is {config.grant_environment!r}: nothing paid here counts.",
                hint="Set grant_environment='sandbox' on a dev or staging stand, or put in the key of the other mode.",
                id="django_cfg.W072",
            ))
    return problems
