<div align="center">

![Django CFG by CMDOP: Django, Frontend and Storybook in a Docker CFG workspace](https://raw.githubusercontent.com/commandoperator/cmdop-djangocfg/7c5ff03067d38fa93bb8302ecc63875dd14b2b20/assets/django-cfg-cmdop-hero.webp)

# Django CFG

[![PyPI](https://img.shields.io/pypi/v/django-cfg?logo=pypi&label=PyPI)](https://pypi.org/project/django-cfg/)
[![Python](https://img.shields.io/badge/Python-3.12%20%7C%203.13-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![Django](https://img.shields.io/badge/Django-5.2%20%7C%206.0%20%7C%206.1-092E20?logo=django&logoColor=white)](https://www.djangoproject.com/)
[![License](https://img.shields.io/badge/License-MIT-8B929A)](https://github.com/commandoperator/cmdop-djangocfg/blob/main/LICENSE)

**Stop wiring Django by hand. Start with the application platform already connected.**

One validated configuration. Built-in Django applications. Generated API clients.
A frontend workspace. Optional Docker development with CMDOP.

[Documentation](https://djangocfg.cmdop.ai/) ·
[Installation](https://djangocfg.cmdop.ai/getting-started/installation) ·
[Built-in apps](https://djangocfg.cmdop.ai/features/built-in-apps/overview) ·
[GitHub Issues](https://github.com/commandoperator/cmdop-djangocfg/issues)

</div>

---

Django CFG is an open-source framework for building production-minded Django
applications. It replaces scattered settings and manual glue with **Pydantic v2
configuration**, a modular application layer, DRF/OpenAPI tooling and a
maintained frontend workspace.

The Python package works on its own. The larger repository adds the frontend,
documentation, Storybook and a separate Docker CFG development environment.
CMDOP connectivity is optional and always separately authorized.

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

## Built-in Django applications

Django CFG registers its own apps in <code>INSTALLED_APPS</code>. Core apps are
wired automatically; feature apps are enabled through typed configuration.
You do not manually copy their app paths into <code>project_apps</code>.

### Always available

| Application | Django app | Purpose |
|---|---|---|
| **Accounts** | <code>django_cfg.apps.system.accounts</code> | OTP sign-in, JWT, OAuth, API keys, profiles, login alerts and abuse protection |
| **TOTP** | <code>django_cfg.apps.system.totp</code> | Two-factor authentication and recovery codes |
| **Mailer** | <code>django_cfg.apps.system.mailer</code> | Localized email content, delivery workflow and send log |
| **Health API** | <code>django_cfg.apps.api.health</code> | Application health endpoints |
| **Commands API** | <code>django_cfg.apps.api.commands</code> | Authenticated management-command API |

Core framework modules also provide Tailwind integration, LLM services,
OpenAPI client generation, sitemap feeds and monitoring.

### Enable with configuration

| Config field | Application | What it adds |
|---|---|---|
| <code>currency</code> | <code>django_cfg.apps.tools.currency</code> | Currency rates and conversion |
| <code>geo</code> | <code>django_cfg.apps.tools.geo</code> | Countries, regions and cities |
| <code>analytics</code> | <code>django_cfg.apps.tools.analytics</code> | First-party pageviews, sessions and attribution; enabled by default |
| <code>chat</code> | <code>django_cfg.apps.tools.chat</code> | Ready-to-use conversation and message models/API |
| <code>payments</code> | <code>django_cfg.apps.payments</code> | Checkout, webhooks, refunds and Stripe-first provider integration |
| <code>simple_history</code> | <code>simple_history</code> | Model change history |
| <code>django_rq</code> | <code>django_cfg.modules.django_rq</code> + <code>django_rq</code> | Background jobs and scheduled tasks |
| <code>mcp</code> | <code>django_cfg.modules.django_mcp</code> | Permissioned application tools for MCP clients |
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

Requires **Python 3.12 or 3.13** and supports **Django 5.2.14+, 6.0 and 6.1**
within the package's declared dependency range.

~~~bash
python -m pip install django-cfg
django-cfg info
~~~

Create a standalone project:

~~~bash
django-cfg create-project myproject
cd myproject
~~~

Then follow the [installation guide](https://djangocfg.cmdop.ai/getting-started/installation)
to configure the database, environment and development server.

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

## The complete development environment

The Python package is only one layer. The canonical repository also contains
the Django reference application and a complete Next.js frontend workspace.

For teams that want an integrated server-side development environment, the
separate **Docker CFG** project brings together:

- the Django CFG reference backend;
- a Next.js site and account cabinet;
- Storybook for the shared UI;
- PostgreSQL and the supporting development services;
- an independently enrolled CMDOP workspace for agent-assisted work on your
  own Git repository through MCP or the SDK.

CMDOP access is not implied by installing Django CFG. A workspace is admitted
by its owner, and each client receives its own approved permissions. This is
a development workflow, **not a turnkey production deployment**. Docker CFG
remains a separate companion project, not a dependency of pip install.

Read the [Docker development quick start](https://djangocfg.cmdop.ai/devops/quick-start),
[CMDOP integration guide](https://djangocfg.cmdop.ai/features/integrations/cmdop)
and [CMDOP documentation](https://docs.cmdop.ai/).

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

The public repository contains the generated Python package, installers and
canonical solution source. The editable Nextra documentation lives once in
the frontend workspace at
<code>solution/projects/frontend/apps/docs/content/</code>; there is no second
root <code>docs/</code> handbook.

- [Source code](https://github.com/commandoperator/cmdop-djangocfg)
- [Issues](https://github.com/commandoperator/cmdop-djangocfg/issues)
- [Contributing](CONTRIBUTING.md)
- [Changelog](CHANGELOG.md)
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
