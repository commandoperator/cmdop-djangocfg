<div align="center">

![Django CFG by CMDOP: Django, Frontend and Storybook in a Docker CFG workspace](https://raw.githubusercontent.com/commandoperator/cmdop-djangocfg/7c5ff03067d38fa93bb8302ecc63875dd14b2b20/assets/django-cfg-cmdop-hero.webp)

# Django CFG

[![PyPI](https://img.shields.io/pypi/v/django-cfg?logo=pypi&label=PyPI)](https://pypi.org/project/django-cfg/)
[![Python](https://img.shields.io/badge/Python-3.12%20%7C%203.13-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![Django](https://img.shields.io/badge/Django-5.2%20%7C%206.0%20%7C%206.1-092E20?logo=django&logoColor=white)](https://www.djangoproject.com/)
[![License](https://img.shields.io/badge/License-MIT-8B929A)](https://github.com/commandoperator/cmdop-djangocfg/blob/main/LICENSE)

**Launch a complete SaaS development stack in one command.**

Django, Next.js, Storybook and a CMDOP workspace, ready to build on.

[Documentation](https://djangocfg.cmdop.ai/) ·
[Installation](https://djangocfg.cmdop.ai/getting-started/installation) ·
[Built-in apps](https://djangocfg.cmdop.ai/features/built-in-apps/overview) ·
[GitHub Issues](https://github.com/commandoperator/cmdop-djangocfg/issues)

</div>

---

Django CFG gives you a working starting point for a SaaS product: a Django API,
a Next.js app and account cabinet, Storybook for the shared UI, and the services
that run them. The Docker workspace runs on a Linux development server; your
editor, browser and AI agent can stay on your computer.

## Start here

- **Run the whole workspace.** Clone the
  [public repository](https://github.com/commandoperator/cmdop-djangocfg), check the
  [Docker prerequisites](https://github.com/commandoperator/cmdop-djangocfg/tree/main/docker-cfg#readme),
  then run `make docker-quickstart` from the repository root on your Docker host.
- **Use Django CFG in your own project.** Run `python -m pip install django-cfg`.
  The library works without Docker, the reference app or CMDOP.

## Three things you get

1. **A container your AI can work in.** Quickstart starts the CMDOP workspace
   alongside the app. Once you admit the machine and grant access, your AI agent
   can connect over MCP or the SDK to work in that checkout. Just starting Docker
   does not enroll the machine or grant access.
2. **A lean Django app.** Django CFG is a reusable Python library for validated
   settings, common application modules and DRF/OpenAPI client generation.
   Your code stays focused on the product instead of rebuilding the same Django
   setup every time.
3. **A development loop that runs on your server.** Open the running app and
   Storybook from your computer, refine UI components independently, and work on
   Django and the API in parallel. Verify the pieces together in the reference
   app before deploying through your production workflow.

## Talk to your agent. Build your app.

Describe a change out loud in a voice-capable AI client instead of typing out
the implementation. Once you've admitted your Docker CFG workspace to CMDOP
and granted that client the access it needs, the agent can edit the checkout
and run its tests on the development host. Review the change in the app or in
Storybook from your laptop before it ships.

For example, in a project's development workspace you might say: “Show the
listing source on the car card, add a Storybook story, and run the tests.”
This is an example workflow. Voice comes from your AI client; CMDOP connects
it to the workspace you approved.

## What comes together

[View the Django CFG platform diagram](https://github.com/commandoperator/cmdop-djangocfg/blob/main/assets/django-cfg-platform.svg).

| Layer | What it provides |
|---|---|
| **Configuration** | Typed Pydantic models, validation at startup, environment-aware settings and explicit feature switches |
| **Django applications** | Accounts, TOTP, mail, analytics, health, management-command API and opt-in business capabilities |
| **API contracts** | Django REST Framework, OpenAPI schemas and generated clients for TypeScript, Python, Go, Rust, Swift and Protocol Buffers |
| **Frontend workspace** | Next.js applications, shared packages, UI components, data clients, widgets and Storybook |
| **Developer workflow** | CLI project creation, code generation, tests, documentation and a Git-root development workflow |
| **Optional environment** | Docker CFG combines the reference application, frontend, Storybook and PostgreSQL; an independently admitted CMDOP workspace enables remote machine work |

## Modules worth knowing about

These are Django CFG capabilities you can use in your own project, whether or
not you run the Docker workspace.

| Module | What you can build with it |
|---|---|
| [Django Admin](https://djangocfg.cmdop.ai/features/modules/django-admin) and [Dashboard](https://djangocfg.cmdop.ai/features/modules/django-dashboard) | Describe admin lists, filters and actions in typed Python. Add your own dashboard tabs with Django views and templates. |
| [Realtime](https://djangocfg.cmdop.ai/features/modules/django-realtime) | Publish typed events from Django to authenticated browsers over WebSockets, with per-topic permissions and replay after reconnect. |
| [Frontend Errors](https://djangocfg.cmdop.ai/features/modules/django-frontend-errors) and [Logging](https://djangocfg.cmdop.ai/features/modules/django-logging) | See recurring browser errors by signature in Admin and emit structured server logs to your own logging platform. |
| [FastAPI ORM Generator](https://djangocfg.cmdop.ai/features/modules/django-fastapi) | Turn Django models into SQLModel tables, Pydantic schemas and async CRUD repositories for a FastAPI service. |
| [LLM Services](https://djangocfg.cmdop.ai/features/modules/django-llm) | Add text, vision and OCR or image generation through a configured provider, with caching and cost tracking. |
| [Telegram](https://djangocfg.cmdop.ai/features/modules/django-telegram) | Send notifications or media through your bot, with rate limiting and duplicate suppression. |
| [App MCP](https://djangocfg.cmdop.ai/features/modules/django-mcp) | Expose permissioned tools for your Django application. This is separate from CMDOP access to its Docker workspace. |

Some modules need an extra, Redis or provider credentials. The
[full module catalog](https://djangocfg.cmdop.ai/features/modules/overview)
shows what each one needs.

## Built-in Django applications

Django CFG registers its own apps in <code>INSTALLED_APPS</code>. Core apps are
wired automatically; feature apps are enabled through typed configuration.
You do not manually copy their app paths into <code>project_apps</code>.

### Included by default

| Application | Django app | Purpose |
|---|---|---|
| **Accounts** | <code>django_cfg.apps.system.accounts</code> | OTP sign-in, JWT, OAuth, API keys, profiles, login alerts and abuse protection |
| **TOTP** | <code>django_cfg.apps.system.totp</code> | Two-factor authentication and recovery codes |
| **Mailer** | <code>django_cfg.apps.system.mailer</code> | Localized email content, delivery workflow and send log |
| **Health API** | <code>django_cfg.apps.api.health</code> | Application health endpoints |
| **Commands API** | <code>django_cfg.apps.api.commands</code> | Authenticated management-command API |
| **Analytics** | <code>django_cfg.apps.tools.analytics</code> | First-party pageviews, sessions and attribution; can be reconfigured or disabled |

### Enable with configuration

| Config field | Application | What it adds |
|---|---|---|
| <code>currency</code> | <code>django_cfg.apps.tools.currency</code> | Currency rates and conversion |
| <code>geo</code> | <code>django_cfg.apps.tools.geo</code> | Countries, regions and cities |
| <code>chat</code> | <code>django_cfg.apps.tools.chat</code> | Ready-to-use conversation and message models/API |
| <code>payments</code> | <code>django_cfg.apps.payments</code> | Checkout, webhooks, refunds and Stripe-first provider integration |
| <code>simple_history</code> | <code>simple_history</code> | Model change history |
| <code>django_rq</code> | <code>django_cfg.modules.django_rq</code> + <code>django_rq</code> | Background jobs and scheduled tasks |
| <code>mcp</code> | <code>django_cfg.modules.django_mcp</code> | Permissioned application tools for MCP clients |
| <code>lead_receiver</code> | <code>django_cfg.modules.django_leads</code> | Signed delivery of leads to a CRM elsewhere |
| <code>notion</code> | <code>django_cfg.modules.django_notion</code> | Notion lead/data delivery |

Each feature remains independently configurable. Optional integrations may
require a matching extra or external service; enabling an app does not silently
provision those services.

See the [complete built-in app reference](https://djangocfg.cmdop.ai/features/built-in-apps/overview)
and [module documentation](https://djangocfg.cmdop.ai/features/modules/).

## Configuration stays readable

A project is a typed configuration object, not a pile of loosely related
environment variables.

~~~python
import os

from django_cfg import (
    AnalyticsConfig,
    CurrencyConfig,
    DjangoConfig,
    GeoConfig,
    PaymentsConfig,
)


class ProjectConfig(DjangoConfig):
    project_name: str = "Acme"
    secret_key: str = os.environ["DJANGO_SECRET_KEY"]

    # Analytics is enabled by default. Configure it explicitly when desired.
    analytics: AnalyticsConfig = AnalyticsConfig()

    # Each block enables and configures its corresponding built-in app.
    currency: CurrencyConfig = CurrencyConfig(target_currency="USD")
    geo: GeoConfig = GeoConfig(countries=["ID", "SG"])
    payments: PaymentsConfig = PaymentsConfig()
~~~

Store a long, unique <code>DJANGO_SECRET_KEY</code> in your secret manager or
environment. Do not commit it. Payments uses the optional Stripe dependency:

~~~bash
python -m pip install "django-cfg[payments]"
~~~

For the full set of configuration fields, defaults and environment variables,
use the [configuration reference](https://djangocfg.cmdop.ai/configuration/).

## Install the framework

Requires **Python 3.12 or 3.13** and **Django 6.1.4+ within the 6.1 series**
(`django>=6.1.4,<6.2`). The canonical lock selects 6.1.4. Earlier Django
lines are not supported by the current release; upgrade the host before
installing it.

~~~bash
python -m pip install django-cfg
django-cfg info
~~~

Create a Git checkout of the complete Docker CFG development workspace (Git required):

~~~bash
django-cfg create-project myproject
cd myproject
~~~

On a supported Linux Docker host, run `make docker-quickstart` from the checkout root.
For a project that only uses the Python library, follow the
[installation guide](https://djangocfg.cmdop.ai/getting-started/installation).
The old shell and PowerShell bootstrap installers are retired. Existing projects
keep their source and data; update their own dependency lock.

## Generate API clients from your Django API

Django CFG connects DRF endpoints to a shared OpenAPI contract and a
multi-language generation pipeline.

| Target | Typical use |
|---|---|
| TypeScript web | React/Next.js clients, hooks, schemas and mocks |
| TypeScript CLI | Standalone Fetch clients without frontend runtime |
| Python | Typed API consumers and service integrations |
| Go | Typed API clients for Go applications |
| Rust | Generated Cargo client crates |
| Swift / Swift Codable | Native Apple clients |
| Protocol Buffers | Schema and service interoperability |

Language-specific generators may require external toolchains. The
[API generation guide](https://djangocfg.cmdop.ai/features/api-generation/overview)
documents target configuration, generated output and the supported workflow.

## Develop on a server, see it on your computer

Run the workspace on the Docker host. From your computer, in a clone of this
repository, run `make docker-forward CFG_SSH_HOST=your-server` using your SSH
host alias and your chosen base port if you changed it. With the defaults, open
`http://localhost:28080` for the app and `http://localhost:28082` for Storybook.
The same tunnel carries Docs and the API, including WebSockets. No server IP
goes into the app's browser URLs.

To let an AI agent work in that checkout, follow the
[CMDOP owner admission steps](https://github.com/commandoperator/cmdop-djangocfg/tree/main/docker-cfg#connect-the-agent).
Agent access and the browser tunnel are separate. The workspace is for
development; production deployment still needs your normal release workflow
and production configuration.

## Explore the documentation

| Start here | What you'll find |
|---|---|
| [Installation](https://djangocfg.cmdop.ai/getting-started/installation) | Create a project and configure its environment |
| [Configuration](https://djangocfg.cmdop.ai/configuration/) | Typed settings, database, cache, storage and security |
| [Built-in applications](https://djangocfg.cmdop.ai/features/built-in-apps/overview) | App inventory and feature switches |
| [API generation](https://djangocfg.cmdop.ai/features/api-generation/overview) | OpenAPI and multi-language clients |
| [Modules](https://djangocfg.cmdop.ai/features/modules/) | Optional framework modules and integrations |
| [Development environment](https://djangocfg.cmdop.ai/devops/quick-start) | Docker CFG workflow and local services |

## Repository

The public repository contains the generated Python package and
canonical solution source. The editable Nextra documentation lives once in
the frontend workspace at
<code>docker-cfg/frontend/apps/docs/content/</code>; there is no second
root <code>docs/</code> handbook.

- [Source code](https://github.com/commandoperator/cmdop-djangocfg)
- [Issues](https://github.com/commandoperator/cmdop-djangocfg/issues)
- [Contributing](https://github.com/commandoperator/cmdop-djangocfg/blob/main/CONTRIBUTING.md)
- [Changelog](https://github.com/commandoperator/cmdop-djangocfg/blob/main/CHANGELOG.md)
- [PyPI](https://pypi.org/project/django-cfg/)

## License

MIT. See [LICENSE](https://github.com/commandoperator/cmdop-djangocfg/blob/main/LICENSE). Django CFG is part of the CMDOP ecosystem;
Django and other third-party projects retain their own names and licenses.

<!-- generated-public-editable-install -->
## Develop from this checkout

The public repository uses a flat package layout: `django_cfg/` contains the
Python package, and the generated root `pyproject.toml` describes that layout.
Use Python 3.12 or newer and run installation from the repository root:

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -e .
```

This installs the declared dependencies and connects imports to this checkout,
so package source edits are visible without reinstalling. Use a separate virtual
environment per consumer. Pin a Git commit when reproducible source is required.
When present, `django_cfg/pyproject.toml` is metadata bundled in the published
wheel; it is not the installation root. Production consumers can continue to install
the versioned `django-cfg` release from PyPI.
