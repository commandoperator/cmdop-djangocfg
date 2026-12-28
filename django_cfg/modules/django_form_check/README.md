# django_form_check

Does a site's form still bring its lead to a person? Once a day, and at each release, one signed lead follows the whole way, and each step has to prove itself.

A stored row says little: leads were stored for weeks while no mail left, a worker stood still, or a note was refused and counted as sent.

## Set it up

```python
# config.py
from django_cfg import DjangoConfig, FormCheck

class MyConfig(DjangoConfig):
    form_checks: list[FormCheck] = [FormCheck(
        name="contact",
        url="https://api.example.com/api/contact/",     # the public address, through the CDN
        origin="https://example.com",                   # the page's origin, when it is another host
        lead="apps.leads.form_check.lead",
        clean="apps.leads.form_check.clean",
        ways=["row", "mail"],
        not_proven={"telegram": "no proof written yet"},
    )]
```

```python
# apps/leads/form_check.py
def lead(run):                       # the JSON that the form sends
    return {"name": "Form check", "email": "team+check@example.com", "message": f"Form check {run.pk}"}

def clean(ids):                      # runs older than a day
    Lead.objects.filter(form_check__in=ids).delete()
```

```python
# the form's view
from django_cfg.modules import django_form_check as form_check

def post(self, request):
    check = form_check.mark(request)                        # FIRST, before request.data; None for a visitor
    lead = Lead.objects.create(..., form_check=check and check.id)
    form_check.prove(check, "row")                          # with None it does nothing
    notify_team.delay(lead.pk)
```

```python
# the worker that really tells the team
from django_cfg.modules.django_email import DjangoEmailService, mail_result

with mail_result(form_check.answer(lead.form_check, "mail")):          # the mail server's answer is the proof
    DjangoEmailService().send_template(..., recipient_list=form_check.recipients(lead.form_check, TEAM))

telegram.send_message(text, trial=bool(lead.form_check),               # silent, and deleted again
                      on_result=form_check.answer(lead.form_check, "telegram"))
```

`recipients()` gives a check the plus form of the same addresses: `team+form-check@example.com`. With a visitor's lead (`None`) all of this does nothing special, so the project needs no `if`.
```python
# where the form hands its lead to a CRM (django_leads)
hand_over(Lead(key=f"enquiry:{lead.pk}", ...), check=lead.form_check)  # way "crm"; another name: way="crm-eu"
```

With a check, `hand_over` keeps and sends nothing. The worker of the real leads asks the receiver whether it would store this one: key, clock, body and its database, with the write taken
back. Only "would store" is a proof; an outage is asked again for ten minutes; a receiver without this question is `not proven`. **Without `check=` the CRM gets a real lead.** It does not
prove that the CRM knows the `source`, nor that somebody there looks. A project that keeps the waiting itself calls `client.check(body)` and `django_leads.asking.report(run, result)`.

For a way of your own: `form_check.prove(lead.form_check, "sms", "accepted")`, or `form_check.fail(...)` after the last try.

Then `migrate`, and `manage.py form_check --run`.

## What the project must do

- **Leave marked rows out** of lists, counts, statistics, conversions and the CRM. The module cannot know your queries. With `class Lead(form_check.FormCheckRow)` the row has its field, and
  `Lead.objects.without_checks()` is where each of them starts. The plain manager shows all rows: the admin and `clean` need the checks.
- **Put the mark on every row** that the request makes, not only on the lead.
- **Send through the same path and worker** as a real lead, or the check proves another way than the real one.
- **Never a real person's address** in `lead()`.
- **A limit** for visitors must run for a check too, only its refusal does not count: `class ContactThrottle(form_check.CheckedThrottle, AnonRateThrottle)`. A check that skips the limit is
  green while the limit's cache is down and every visitor gets an error.

## Off and on

`FormCheck(enabled=False)`: the schedule sends nothing and `manage.py form_check` says `OFF`, exit code 0. App, tables and the form's own code stay, so the switch is a setting and a restart. `--run`
still sends one by hand: do that first on a live site, look at the row, then switch on. A browser that is started elsewhere has its own list: take the site out there.

## What happens

1. With `origin` on another host: the browser's preflight.
2. A probe without a lead: does the endpoint read the mark? If not, no lead is sent, because it would be stored as a real one.
3. The lead. The mark is one header, `X-Form-Check`: HMAC-SHA256 over the run, the time, the path and the exact body, with a key made from `SECRET_KEY`; five minutes, once. A wrong one is
   a 400 and never a lead.
4. The ways, each until its proof or `wait_minutes`.

| Result | Means | Exit code |
|---|---|---|
| green | every way is proven | 0 |
| red | a step or a way failed, one was silent for too long, or the check itself has not run for longer than planned | 1 |
| not proven | a way of `not_proven`, or the code said `cannot()` | 2 |

Red is one ERROR in the log, so one alert of `django_monitor`, not one for each run. Green is silent. `manage.py form_check --json` has the same shape in every project.

## The page itself: a browser

The check above comes from the server: it sees neither the page, nor its script, nor its CSP. The second half is a real browser that opens the page, fills the form in and presses the button. Name
the `page` in `FormCheck`, and run the tool of the shared practice where `playwright` is installed, once a day and after a release:

```bash
node form-check-browser.mjs contact --steps form.json --server "docker exec -i site-django python manage.py"
```

```json
{ "steps": [ {"fill": "Name", "value": "Form check"}, {"fill": "Email", "value": "team+form-check@example.com"}, {"check": "I agree"}, {"click": "Send"} ],
  "says": "Thank you", "block": ["googletagmanager.com"] }
```

The page sends its form as always. The tool holds the request, has the server sign its exact body (`manage.py form_check_browser`; the key never leaves the server) and lets it go. Unsigned it never
leaves. Put the hosts of your analytics into `block`, or the check counts as a visitor. With `page` set, `manage.py form_check` shows this half in a line of its own, and no result for longer than
`every_hours` is red.

Before a release that touches the form, on localhost too, `--look` walks the steps up to the last button, sends nothing and needs no server. It names a step that is gone, and what stands there instead:

```bash
node form-check-browser.mjs --look --page http://localhost:3000/contact --steps form.json
```

### Many sites, once a day

`form-checks-daily.py` of the shared practice does this for a list of sites on one host. The browser sits in a container without a secret, without the Docker socket and without a way to any
site's server: it is given one page and says which bytes the page wants to send. The script on the host has the site sign exactly these. A red form is told by the site's own monitor; the
script fails only when it could not do its work. `"only": ["cdn.example.com"]` in a site's entry lets the browser reach nothing but the page, its endpoint and these hosts.

## What it does not see

A captcha in front of the endpoint: its view needs to ask `mark()` before it. There is no key that switches a captcha off, on purpose.

A form that only a signed-in account can send: let the check in by a permission, not by an authentication class.

```python
permission_classes = [IsAuthenticated | form_check.SignedMark]

class Meta:                                                                # of the lead: a person or a check, never neither
    constraints = [form_check.person_or_check("user", name="lead_of_a_person_or_check")]
```

The check has no account: its lead is stored without a user. This proves the way of the lead and not the sign-in. The browser half opens the page as a stranger, so leave `page` out for such a form.

If the whole scheduler is dead, no alarm can come from inside: whoever reads `manage.py form_check` sees it.
