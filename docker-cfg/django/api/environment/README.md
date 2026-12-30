# The environment

`loader.py` reads the environment into typed classes; the rest of the project uses `env` and never `os.environ`.

```python
from api.environment import env

env.database.url
env.email.host
```

A variable of the process wins over all files. Of the files, which are not in Git, the later one wins:

| File | When it is read |
|---|---|
| `.env` | Always |
| `.env.prod` | With `IS_PROD=true` in the process environment |
| `.env.secrets` | Always, last |

A section has its prefix and two underscores, a list is JSON:

```bash
DATABASE__URL="postgresql://user:password@localhost:5432/myproject"
EMAIL__HOST="smtp.example.com"
SECURITY_DOMAINS='["example.com","api.example.com"]'
```

`IS_PROD`, `IS_DEV` and `IS_TEST` count only in the process environment, not in a file. In production `SECRET_KEY` has to be your own, with 50 characters or more.

To add a setting: a field with a type and a default in `loader.py`, then use it in `api/settings/config.py`.
