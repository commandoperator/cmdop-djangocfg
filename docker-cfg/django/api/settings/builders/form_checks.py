"""Forms whose way to a person is checked. ``DEMO__FORM_CHECK=true``: needs a worker (`make rq`), `rqcron` for the daily run, and mail."""

from __future__ import annotations

from django_cfg import FormCheck

from api.environment import env


def build_form_checks() -> list[FormCheck]:
    if not env.demo.form_check:
        return []
    return [
        FormCheck(
            name="contact",
            url=f"{env.app.api_url}/apix/contact/requests/",
            origin=env.app.site_url,
            page=f"{env.app.site_url}/contact",  # the half in a browser: apps/contact/browser-check.json
            lead="apps.contact.form_check.lead",
            clean="apps.contact.form_check.clean",
            ways=["row", "visit", "mail"],
            wait_minutes=5,
        ),
    ]
