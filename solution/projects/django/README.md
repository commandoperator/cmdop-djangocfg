# Django CFG Demo Project

A demonstration project for **django-cfg** - showcasing modern type-safe Django configuration using Pydantic v2 and YAML.

## What is this?

This is a **fully-functional example** of a crypto trading Django application that demonstrates:

- Type-safe configuration via Pydantic v2
- YAML-based environment settings
- Unfold Admin with custom navigation
- OpenAPI/Swagger documentation
- JWT authentication
- RPC over WebSocket (django-ipc)
- Payment integration (NowPayments)
- Dynamic settings (Constance)

## Quick Start

### 1. Install Dependencies

Dependencies are declared in `pyproject.toml` and reproducibly pinned in
`uv.lock`. **Django is selected through the `django-cfg[full,realtime]`
dependency**, not by a separate Django 5.x constraint. The current verified
lock resolves Django 6.1.3 and django-cfg 2.4.113.

```bash
# Reproducible install using the reviewed lockfile
uv sync --locked

# Optional framework source contribution workflow, for maintainers only
make install-local
```

Do not install the legacy `requirements.txt` or use Poetry for this project.
Only change `uv.lock` through an intentional, reviewed dependency update.

### 2. Setup Database

```bash
# Apply migrations
make migrate

# Or populate with sample data
make populate  # Clears DB and creates examples
```

### 3. Run

```bash
# Development server (automatically kills processes on port 8000)
make dev
```

Server will start at http://127.0.0.1:8000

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

## Main Commands

### Development

```bash
make dev           # Run development server
make kill-ports    # Kill processes on port 8000
make shell         # Django shell
make claude        # Start Claude Code
```

### Database

```bash
make migrate       # Apply all migrations
make populate      # Clear DB and populate with examples
```

### Configuration

```bash
make config        # Show current configuration
make check         # Django system checks
make check-settings # Check django-cfg settings
```

### URLs & Structure

```bash
make show-urls     # Show all URL patterns
make list-urls     # List URLs (Rich format)
make check-endpoints # Check API endpoints status
make tree          # Show project structure
```

### API

```bash
make api           # Generate OpenAPI clients
```

### Users

```bash
make superuser     # Create superuser
```

### Tasks (Dramatiq)

```bash
make tasks-status  # Task queue status
make tasks-worker  # Run Dramatiq worker
make tasks-clear   # Clear pending tasks
```

### Testing

```bash
make test          # Run tests
```

### Other

```bash
make manage CMD="command" # Run manage.py command
make commit        # git add + commit + push
```

## Key Files

```
api/
├── config.py              # Main config (DjangoConfig)
├── settings.py            # Auto-generated Django settings
├── urls.py                # URL routes
└── environment/
    ├── config.dev.yaml    # Development settings
    └── loader.py          # YAML config loader

apps/
├── profiles/              # User profiles
└── crypto/                # Crypto (Coins, Exchanges, Wallets)
```

## How It Works

### 1. YAML Configuration

`api/environment/config.dev.yaml`:
```yaml
env:
  env_mode: development

app:
  name: "Django CFG Demo"
  site_url: "http://localhost:8000"

database:
  url: "postgresql://user:pass@localhost/db"

payments_api_keys:
  nowpayments_api_key: "your-key"
```

### 2. Type-safe Config Class

`api/config.py`:
```python
from django_cfg import DjangoConfig

class DjangoCfgConfig(DjangoConfig):
    project_name: str = env.app.name
    debug: bool = env.debug
    secret_key: str = env.secret_key

    # All other settings...
```

### 3. Django Settings

`api/settings.py`:
```python
from api.config import config
locals().update(config.get_all_settings())
```

One line replaces hundreds of configuration lines!

## Admin Panel

- **URL**: http://127.0.0.1:8000/admin/
- **Theme**: Unfold (dark mode)
- **Navigation**: Auto-generated from config
- **Dashboard**: Custom metrics (users, orders, wallets, etc.)

## API Documentation

- **Swagger UI**: http://127.0.0.1:8000/api/schema/swagger-ui/
- **ReDoc**: http://127.0.0.1:8000/api/schema/redoc/
- **Health Check**: http://127.0.0.1:8000/healthz/ready

## Useful Links

- 📚 Django CFG Docs: https://djangocfg.cmdop.ai
- 🎨 Unfold Admin: https://unfoldadmin.com
- 🔌 DRF: https://www.django-rest-framework.org

## License

MIT
