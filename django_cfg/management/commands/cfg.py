from django.core.management.base import BaseCommand, CommandError

from django_cfg.core.admin_access import get_admin_prefix
from django_cfg.core.operator_exposure import PROBE_PATHS, exposure_findings
from django_cfg.core.site import resolve_sites
from django_cfg.core.state.registry import get_current_config


class Command(BaseCommand):
    help = "Audit operator exposure from public origins and inspect Docker port and router declarations."
    requires_system_checks = []

    def add_arguments(self, parser):
        parser.add_argument("area", choices=["exposure"])
        parser.add_argument("action", choices=["check"])
        parser.add_argument("--origin", action="append", help="Public web or gateway origin. Repeat for each host.")
        parser.add_argument("--path", action="append", default=[], help="Additional operator path to probe.")
        parser.add_argument("--docker-project", help="Restrict inspection to a Compose project.")

    def handle(self, *args, **options):
        from django_cfg.modules.django_generator.openapi.service import get_openapi_service

        config = get_current_config()
        origins = options["origin"]
        if origins is None:
            if config is None:
                raise CommandError("No site registry is loaded. Supply --origin for each public host.")
            origins = [site.site_url for site in resolve_sites(config)]
            # A closed API may have an internal Docker URL. Supply public gateways
            # explicitly through --origin when they have separate origins.
        paths = [get_admin_prefix(), *PROBE_PATHS, *options["path"]]
        if config is not None:
            service = get_openapi_service()
            if service.config and service.is_enabled():
                paths.extend(
                    f"/cfg/openapi/{group.name}/{suffix}/"
                    for group in service.list_groups()
                    for suffix in ("schema", "docs", "redoc")
                )
        try:
            findings = exposure_findings(origins, paths, options["docker_project"])
        except ValueError as exc:
            raise CommandError(str(exc)) from exc
        for finding in findings:
            self.stdout.write(str(finding))
        if any(not item.passed for item in findings):
            raise CommandError("Operator exposure check failed")
