"""Create a Git checkout of the supported Docker CFG development workspace."""

import shutil
import subprocess
import tempfile
from pathlib import Path, PureWindowsPath

import click

from django_cfg.config import LIB_GITHUB_URL, LIB_SITE_URL


@click.command()
@click.argument("project_name")
@click.option("--path", "-p", type=click.Path(file_okay=False, path_type=Path),
              default=".", help="Parent directory where to create the project.")
@click.option("--force", "-f", is_flag=True,
              help="Keep an existing directory as <name>.pre-create before replacing it.")
def create_project(project_name: str, path: Path, force: bool) -> None:
    """Clone the public Docker CFG workspace. Requires Git."""
    if (not project_name.strip() or project_name in {".", ".."}
            or "/" in project_name or "\\" in project_name or PureWindowsPath(project_name).drive
            or project_name.startswith("-") or any(ord(c) < 32 for c in project_name)):
        raise click.BadParameter("Choose a single project directory name.", param_hint="PROJECT_NAME")
    parent = path.expanduser().resolve()
    target = parent / project_name
    backup = parent / (project_name + ".pre-create")
    if target.is_symlink() or (target.exists() and not target.is_dir()):
        raise click.ClickException("The destination must be a real directory, not a link or file.")
    if target.exists() and not force:
        raise click.ClickException(f"Directory already exists: {target}")
    if target.exists() and (backup.exists() or backup.is_symlink()):
        raise click.ClickException(f"Backup already exists: {backup}")
    git = shutil.which("git")
    if not git:
        raise click.ClickException("Install Git to create a Docker CFG checkout.")
    moved = False
    try:
        parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix=".django-cfg-clone-", dir=parent) as raw:
            staged = Path(raw) / "checkout"
            # The shared practice (`@agents`, the development rules every project reads) comes along.
            subprocess.run([git, "clone", "--depth", "1", "--single-branch", "--branch", "main",
                            "--recurse-submodules", "--shallow-submodules",
                            "--", f"{LIB_GITHUB_URL}.git", str(staged)],
                           check=True, timeout=180)
            required = (".git", "Makefile", "docker-cfg/compose.yaml",
                        "docker-cfg/django/manage.py", "docker-cfg/frontend/package.json", "workflow")
            if not all((staged / name).exists() for name in required):
                raise click.ClickException("The public checkout is missing the Docker CFG workspace.")
            if target.is_symlink() or (target.exists() and (not target.is_dir() or not force)):
                raise click.ClickException(f"Destination changed while cloning: {target}")
            if target.exists():
                if backup.exists() or backup.is_symlink():
                    raise click.ClickException(f"Backup already exists: {backup}")
                target.rename(backup)
                moved = True
            try:
                staged.rename(target)
            except OSError:
                if moved and not target.exists() and not target.is_symlink():
                    backup.rename(target)
                raise
    except (OSError, subprocess.SubprocessError) as exc:
        raise click.ClickException(f"Could not create the Docker CFG checkout: {exc}") from exc
    click.echo(f"Created Docker CFG workspace: {target}")
    if moved:
        click.echo(f"Previous directory kept at: {backup}")
    click.echo("From the checkout root on a supported Linux Docker host: make docker-quickstart")
    click.echo(f"Documentation: {LIB_SITE_URL}")
