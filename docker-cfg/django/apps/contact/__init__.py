"""Contact form: the reference for a form whose way to a person is checked (`django_cfg.modules.django_form_check`).

A visitor's request is stored (`api.py`), a worker mails it to the team (`tasks.py`), and the mail server's answer is the
proof. With `DEMO__FORM_CHECK=true` one signed request a day takes the same way (`form_check.py`); the demo app's
`/contact` page and `browser-check.json` are for the half in a real browser.
"""
