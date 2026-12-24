"""Payments: one super application for one-time charges and subscriptions, with Stripe as the default payer.

The umbrella composes and keeps no models. Its three children each own facts:

    gateway        cfg_payments_gateway        who an owner is to a payer; which events the payer sent
    charges        cfg_payments_charges        Payment: one finite charge
    subscriptions  cfg_payments_subscriptions  Subscription, OpenCheckout: a continuing agreement and its purchase

A payer (`providers/stripe/`) is not an application: it translates and keeps nothing. `charges` and `subscriptions` never
import each other or a payer's module; they get a payer through `contract.py`.

The children stand directly under this package and not in an `apps/` folder, so that `apps.py` stays where Django looks
for it. All four are installed together by `PaymentsConfig(enabled=True)`.
"""
