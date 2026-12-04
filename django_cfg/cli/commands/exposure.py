import click

from django_cfg.core.operator_exposure import PROBE_PATHS, exposure_findings


@click.group()
def exposure():
    """Audit private operator surfaces."""


@exposure.command()
@click.option("--origin", multiple=True, required=True, help="Public site or gateway origin. Repeat for each host.")
@click.option("--admin-path", default="/admin/", show_default=True)
@click.option("--path", multiple=True, help="Additional operator path. Repeat for each path.")
@click.option("--docker-project", help="Restrict inspection to a Compose project.")
def check(origin, admin_path, path, docker_project):
    """Check HTTP 404s and Docker exposure without changing the deployment."""
    try:
        findings = exposure_findings(origin, (admin_path, *PROBE_PATHS, *path), docker_project)
    except ValueError as exc:
        raise click.ClickException(str(exc)) from exc
    for finding in findings:
        click.echo(finding)
    if any(not item.passed for item in findings):
        raise click.exceptions.Exit(1)
