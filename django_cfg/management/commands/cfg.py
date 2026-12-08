from django.core.management.base import BaseCommand, CommandError

from django_cfg.core.admin_access import get_admin_prefix
from django_cfg.core.operator_exposure import PROBE_PATHS, exposure_findings, public_registry_origins
from django_cfg.core.site import declared_urls
from django_cfg.core.state.registry import get_current_config


class Command(BaseCommand):
    help = ("Audit operator exposure from public origins and inspect Docker port and router declarations; "
            "`cfg mcp-consent check` requests the MCP consent page the backend redirects to.")
    requires_system_checks = []

    def add_arguments(self, parser):
        parser.add_argument("area", choices=["exposure", "mcp-consent"])
        parser.add_argument("action", choices=["check"])
        parser.add_argument("--origin", action="append", help="Public web or gateway origin. Repeat for each host.")
        parser.add_argument("--path", action="append", default=[], help="Additional operator path to probe.")
        parser.add_argument("--docker-project", help="Restrict inspection to a Compose project.")
        parser.add_argument("--url", action="append", default=[], help="mcp-consent: an extra consent URL to request.")
        parser.add_argument("--timeout", type=float, default=7.0)

    def handle(self, *args, **options):
        if options["area"] == "mcp-consent":
            return self._mcp_consent(options)
        from django_cfg.modules.django_generator.openapi.service import get_openapi_service

        config = get_current_config()
        origins = list(options["origin"] or ())
        if config is not None:
            origins.extend(public_registry_origins(declared_urls(config)))
        if not origins:
            raise CommandError("No public site origins are available. Supply --origin for each public host.")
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

    def _mcp_consent(self, options):
        from django_cfg.modules.django_mcp.consent_check import run

        findings = run(get_current_config(), options["url"], timeout=options["timeout"])
        if not findings:
            self.stdout.write("No MCP OAuth profile and no --url: nothing to check.")
            return
        for finding in findings:
            self.stdout.write(str(finding))
        if any(f.level == "fail" for f in findings):
            raise CommandError("MCP consent page check failed")
