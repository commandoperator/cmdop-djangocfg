# Django CFG by CMDOP

![Django CFG by CMDOP: Django, Frontend and Storybook in a Docker CFG workspace](https://raw.githubusercontent.com/commandoperator/cmdop-djangocfg/7c5ff03067d38fa93bb8302ecc63875dd14b2b20/assets/django-cfg-cmdop-hero.webp)

**Type-safe Django. A complete application workspace. Part of CMDOP AI.**

[![PyPI](https://img.shields.io/pypi/v/django-cfg)](https://pypi.org/project/django-cfg/)
[![Python](https://img.shields.io/badge/python-3.12%20%7C%203.13-blue)](https://www.python.org/)
[![Django](https://img.shields.io/badge/Django-5.2%20LTS%20%7C%206.0%20%7C%206.1-green)](https://www.djangoproject.com/)
[![License](https://img.shields.io/badge/license-MIT-blue)](https://github.com/commandoperator/cmdop-djangocfg/blob/main/LICENSE)

[Documentation](https://djangocfg.cmdop.ai/) ·
[CMDOP AI](https://cmdop.ai/) ·
[Issues](https://github.com/commandoperator/cmdop-djangocfg/issues)

Django CFG is an open-source framework for building typed Django
applications and their frontend workspaces. It replaces hand-maintained
configuration with validated Pydantic models and brings backend,
generated API clients, frontend components, developer documentation
and Docker development together in one reusable solution.

Use the Python package independently, or run the complete reference
workspace with optional CMDOP connectivity. The framework does not
require a CMDOP account to run.

## What you get

| Layer | Capabilities |
|---|---|
| Django | Typed configuration, modular apps, admin, authentication, storage and jobs |
| API | DRF/OpenAPI contracts and generated TypeScript, Python and Go clients |
| Frontend | Next.js, layouts, i18n, UI components, data clients and widgets |
| Realtime | WebSocket workflows and supported streaming integrations |
| Development | Git-root workflow, isolated Docker runtime, Docs, Demo and Storybook |
| Delivery | Verified frontend builds, immutable SSR images and retained static assets |
| AI and MCP | Read-only documentation assistance, authenticated project tools and optional machine connectivity |

## Install the Python package

~~~sh
python -m pip install django-cfg
django-cfg info
~~~

Requires Python 3.12 or 3.13 and Django 5.2 LTS (5.2.14 or newer), 6.0 or 6.1.
Start with the base package or choose optional extras. See the
[installation guide](https://djangocfg.cmdop.ai/getting-started/installation).

For a standalone starter:

~~~sh
django-cfg create-project myproject
cd myproject
~~~

Follow the installation guide to configure and run your application.
This package-only route is not the complete Git-root workflow.

## Run the complete development workspace

On an owned Linux host with Docker Engine, Compose v2, Buildx, Git,
Python 3.10 or newer, curl and OpenSSL with Ed25519 support, follow
the [DevOps quick start](https://djangocfg.cmdop.ai/devops/quick-start)
and [canonical runtime instructions](https://github.com/commandoperator/cmdop-djangocfg/blob/main/solution/docker/README.md).
This is a development environment, not a production deployment.

~~~sh
git clone https://github.com/commandoperator/cmdop-djangocfg.git
cd cmdop-djangocfg
git rev-parse HEAD

# Provision the base images if not already available.
docker pull postgres:17-alpine
docker pull redis:7.4-alpine
docker pull nginx:1.28-alpine

python3 solution/docker/scripts/canonical_launcher.py init \
  --root "$PWD" --state-dir "$HOME/.local/share/my-django-cfg" \
  --project my-django-cfg --base-port 28080 --machine my-django-cfg-dev
python3 solution/docker/scripts/canonical_launcher.py bootstrap \
  --env-file "$HOME/.local/share/my-django-cfg/private.env"
python3 solution/docker/scripts/canonical_launcher.py inspect \
  --env-file "$HOME/.local/share/my-django-cfg/private.env"
python3 solution/docker/scripts/canonical_launcher.py start \
  --env-file "$HOME/.local/share/my-django-cfg/private.env"
python3 solution/docker/scripts/canonical_launcher.py status \
  --env-file "$HOME/.local/share/my-django-cfg/private.env"
curl --fail http://127.0.0.1:28083/healthz/ready
~~~

Choose unused ports and a unique project identity. Bootstrap verifies
the signed CMDOP toolbox input and installs locked dependencies.
The launcher keeps private state outside Git, uses isolated
application services and exposes loopback previews only by default.

| Local service | Example |
|---|---|
| Demo | localhost:28080 |
| Docs | localhost:28081 |
| Storybook | localhost:28082 |
| Django API | localhost:28083 |

The public docs website hosts documentation only. Run Demo and API
inside your own workspace.

## AI and MCP integration

Choose the permission boundary appropriate to your assistant:

- **Documentation:** the local documentation MCP in `@djangocfg/nextjs`
  exposes read-only `search_docs` and `get_docs` over stdio, using the
  static documentation index. It requires a released package with this
  functionality and the published index; there is no hosted documentation
  MCP endpoint.
- **Application MCP:** authorized project users can connect with their
  own credentials, or OAuth when enabled. The user-facing profile exposes
  only eligible tools, with per-operation authorization still required.
  The deployment operator profile is separate. The default Django Admin
  Overview is an operational dashboard, not an
  embedded MCP connection or chat client.
- **CMDOP:** optional development-machine connectivity requires separate
  machine admission and permissions. Documentation or application MCP
  access does not grant machine control.

See the [AI and MCP integration guide](https://djangocfg.cmdop.ai/guides/ai-mcp)
and [Connect assistants](https://djangocfg.cmdop.ai/features/modules/django-mcp/connect-assistants).

## Develop with CMDOP

CMDOP provides optional machine connectivity for developers and AI
clients. The workspace supports explicit machine admission and
cooperative Git-root development. The launcher does not enroll
machines automatically or grant external access.

- [Development workflow](https://github.com/commandoperator/cmdop-djangocfg/blob/main/workflow/README.md)
- [Remote development](https://djangocfg.cmdop.ai/devops/remote-development)
- [CMDOP documentation](https://docs.cmdop.ai/)

## Build and verify frontend images

The [SSR workflow](https://github.com/commandoperator/cmdop-djangocfg/blob/main/solution/docker/scripts/ssr/README.md) builds from
committed source and frozen dependencies, verifies candidate receipts,
checks the complete runtime image inventory and runs HTTP smoke tests.
Retained immutable static assets support compatible rollback preparation.
These are build-only tools; production routing, state, TLS and activation
belong to the deployment owner.

## Repository layout

~~~text
django_cfg/                    Python package
solution/projects/django/     Reference Django application
solution/projects/frontend/   Apps, packages and widgets
solution/docker/              Canonical runtime and SSR tools
workflow/                     Cooperative development workflow
installers/                   Installer entry points
~~~

## Documentation and contributions

Read the [documentation](https://djangocfg.cmdop.ai/) for setup,
configuration, API generation, frontend architecture and operations.
Report bugs in [GitHub Issues](https://github.com/commandoperator/cmdop-djangocfg/issues).
See [CONTRIBUTING.md](https://github.com/commandoperator/cmdop-djangocfg/blob/main/CONTRIBUTING.md) and [CHANGELOG.md](https://github.com/commandoperator/cmdop-djangocfg/blob/main/CHANGELOG.md).

## License

MIT. See [LICENSE](https://github.com/commandoperator/cmdop-djangocfg/blob/main/LICENSE). Django CFG is part of the CMDOP AI ecosystem.
Django and other third-party projects retain their names and licenses.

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
