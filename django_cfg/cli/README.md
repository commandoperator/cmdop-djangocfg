# Django CFG command line

Install with `python -m pip install django-cfg`. Run `django-cfg info` to check
the installed package. The Python library also works in an existing Django
project without Docker.

## Start a Docker CFG checkout

Requires Git. This clones the public Git root, including Makefile, Django,
frontend, Storybook, Docs, and workspace instructions. It does not start
containers, enroll a machine, or change a database.

```bash
django-cfg create-project myproject
cd myproject
make docker-quickstart
```

Run the last command on a supported Linux Docker host. Use `--path` to choose
the parent's directory. If you explicitly use `--force`, the old directory is
preserved as `myproject.pre-create` after the new clone has passed its checks.
A pre-existing backup, symlink, or non-directory destination is refused.

For the quickstart and existing installations, see
https://djangocfg.cmdop.ai/getting-started/installation.
