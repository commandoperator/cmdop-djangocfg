# The Django project of the sample

A small API that shows django-cfg at work. The docs walk through it:
https://djangocfg.cmdop.ai/guides/sample-project/overview

## Start

Needs Python 3.12 or newer, [uv](https://docs.astral.sh/uv/) and a Redis at `localhost:6379`. Without `DATABASE__URL` it runs on SQLite in `db/`.

```bash
uv sync --locked
uv run python manage.py migrate
uv run python manage.py superuser
uv run python manage.py runserver
```

`uv.lock` is what is installed. Change it only by an intended, reviewed update; `requirements.txt` is not used.

| Address | What is there |
|---|---|
| `/admin/` | The admin |
| `/apix/crypto/coins/` | An endpoint anybody may read |
| `/cfg/openapi/crypto/docs/` | The API's own page, one for each group |
| `/healthz/ready` | How the database and the cache are, under `checks` |

## Where things are

| Path | What |
|---|---|
| `api/environment/loader.py` | Reads the environment into typed classes |
| `api/settings/config.py` | The one configuration class; its long parts are in `api/settings/builders/` |
| `api/settings/base.py` | Turns it into Django settings |
| `apps/` | `contact`, `crypto`, `dashboard`, `profiles`, `realtime_demo` |
| `generation.py` | Which API clients are generated, and where to |

## Commands

```bash
make dev            # the development server
make asgi           # the same with WebSockets
make rq             # a worker for background jobs; clears the queues first
make rq-scheduler   # what runs by the clock
make gen            # generate the API clients
make test           # the tests, on SQLite in memory
make show-urls      # every address
```

## Private development admin (source candidate)

The ordinary Django admin keeps its configured prefix (normally /admin/ in
development), authentication and production access policy. This optional
workflow is for an owned, isolated loopback development instance. It is not
a public password bypass and is disabled by default.

The actual installed django-cfg package must contain the privileged OTP
hardening capability. The previously installed package is deliberately
refused. After upgrading through the reviewed dependency workflow, applying
migrations, and verifying private access, explicitly set
DJANGOCFG_PRIVATE_PREVIEW_ADMIN=1 in the Django process environment.
The profile requires explicit IS_DEV=true, DEBUG, local preview origins and
a dedicated instance secret. Canonical Docker launcher opt-in wiring and
native CMDOP HTTP Gate integration remain separate acceptance steps.

Open the configured admin prefix followed by preview-login/ (for example
/admin/preview-login/), choose Request admin access, and use the already
authorized machine connection to approve the exact request:

    python manage.py preview_admin approve REQUEST_ID

The request ID identifies a browser-bound, two-minute, single-use request;
it is not a password or bearer credential. Only approve a request you
initiated in your own browser. Continue to admin to receive the normal
Django session, with a fixed 15-minute expiry. The dedicated CustomUser has
an unusable password and is never a test account. The command creates it
on first approval; it cannot elevate an existing ordinary user.

To revoke pending requests and the dedicated operator's sessions:

    python manage.py preview_admin revoke

The sample create_default_admin command provisions this same dedicated
identity only in the enabled profile. It no longer creates a shared
hardcoded-password account. Ordinary password/OTP login is not replaced.
Existing regular-user development OTP convenience remains separate; staff
and superusers cannot use the development or test-account OTP bypass.

No HTTP header, loopback Host, arbitrary username or public tunnel URL
can approve a request. Native Gate automation requires the authenticated
owner context, a separate privileged grant, exact browser/exposure binding,
and real denied-access and revocation acceptance. Do not expose development
services publicly or enable this profile in production.
