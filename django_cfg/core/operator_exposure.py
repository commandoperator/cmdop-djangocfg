"""Read-only HTTP and Docker checks for operator exposure."""

from dataclasses import dataclass
from ipaddress import ip_address
import json
import re
import subprocess
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from .operator_access import OPERATOR_PATHS

PROBE_PATHS = tuple(path for path in OPERATOR_PATHS if path != "/cfg/openapi/") + (
    "/cfg/admin/dashboard/", "/django-rq/metrics/",
    "/healthz/ready/drf/", "/cfg/openapi/cfg/schema/", "/cfg/openapi/cfg/docs/", "/cfg/openapi/cfg/redoc/",
)
_OPERATOR_IMAGE = re.compile(r"(?:^|[/_-])(flower|grafana|pgadmin[0-9]*|rq[-_]dashboard|traefik)(?:$|[/_-])")
_INSPECT_FIELDS = (
    '{"Name":{{json .Name}},"Config":{"Image":{{json .Config.Image}},"Labels":{{json .Config.Labels}}},'
    '"HostConfig":{"PortBindings":{{json .HostConfig.PortBindings}},"NetworkMode":{{json .HostConfig.NetworkMode}}},'
    '"NetworkSettings":{"Ports":{{json .NetworkSettings.Ports}}}}'
)


@dataclass(frozen=True)
class Finding:
    passed: bool
    message: str

    def __str__(self):
        return f"{'PASS' if self.passed else 'FAIL'} {self.message}"


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def http_status(url):
    try:
        with build_opener(_NoRedirect()).open(Request(url), timeout=7) as response:
            return response.status
    except HTTPError as exc:
        exc.close()
        return exc.code


def public_origin(value):
    parts = urlsplit(value)
    if parts.scheme not in ("http", "https") or not parts.hostname or parts.username is not None:
        raise ValueError("Public origins must be HTTP(S) URLs without credentials")
    return f"{parts.scheme}://{parts.netloc}"


def public_registry_origins(urls):
    """Select public HTTP(S) registry entries, excluding internal service names."""
    origins = []
    for value in urls:
        parsed = urlsplit(value)
        if parsed.scheme not in ("http", "https") or not parsed.hostname:
            continue
        host = parsed.hostname.rstrip(".")
        try:
            is_public = ip_address(host).is_global
        except ValueError:
            is_public = "." in host and not host.endswith((".local", ".internal", ".localhost", ".svc"))
        if is_public:
            origins.append(public_origin(value))
    return tuple(dict.fromkeys(origins))


def probe_operators(origins, paths, status=http_status):
    findings = []
    selected = tuple(dict.fromkeys(public_origin(origin) for origin in origins))
    if not selected:
        raise ValueError("Supply at least one public origin")
    for path in dict.fromkeys(paths):
        if not path.startswith("/") or path.startswith("//") or "\\" in path or "?" in path or "#" in path:
            raise ValueError("Probe paths must be absolute URL paths")
        for origin in selected:
            url = origin + path
            try:
                code = status(url)
                findings.append(Finding(code == 404, f"GET {url} → {code} (expected 404)"))
            except (OSError, URLError) as exc:
                findings.append(Finding(False, f"GET {url} → {type(exc).__name__}"))
    return findings


def inspect_operators(containers):
    findings = []
    for container in containers:
        name = container["Name"].lstrip("/")
        config = container.get("Config") or {}
        host_config = container.get("HostConfig") or {}
        image = config.get("Image", "").lower().split("@", 1)[0]
        repository = image.rsplit("/", 1)[-1].split(":", 1)[0]
        if _OPERATOR_IMAGE.search(repository):
            labels = config.get("Labels") or {}
            routers = sorted(key for key in labels if re.match(r"traefik\.(http|tcp|udp)\.routers\.", key, re.I))
            findings.append(Finding(not routers, f"{name} Traefik routers: {', '.join(routers) or 'none'}"))
            if host_config.get("NetworkMode") == "host":
                findings.append(Finding(False, f"{name} shares the host network"))
        bindings = set()
        for mapping in (host_config.get("PortBindings"), (container.get("NetworkSettings") or {}).get("Ports")):
            for target, entries in (mapping or {}).items():
                for entry in entries or ():
                    bindings.add((entry.get("HostIp") or "0.0.0.0", entry["HostPort"], target))
        for address, port, target in sorted(bindings):
            display = f"[{address}]" if ":" in address else address
            findings.append(Finding(
                address not in {"0.0.0.0", "::"}, f"{name} publishes {display}:{port} → {target}",
            ))
    return findings


def docker_inventory(project=None):
    command = ["docker", "ps", "-q"]
    if project:
        command += ["--filter", f"label=com.docker.compose.project={project}"]
    ids = subprocess.run(command, check=True, capture_output=True, text=True, timeout=15).stdout.split()
    if not ids:
        return []
    output = subprocess.run(
        ["docker", "inspect", "--format", _INSPECT_FIELDS, *ids],
        check=True, capture_output=True, text=True, timeout=30,
    ).stdout
    return [json.loads(line) for line in output.splitlines()]


def exposure_findings(origins, paths, project):
    findings = probe_operators(origins, paths)
    try:
        containers = docker_inventory(project)
    except (OSError, subprocess.SubprocessError, ValueError) as exc:
        return [*findings, Finding(False, f"Docker inventory unavailable ({type(exc).__name__})")]
    if not containers:
        return [*findings, Finding(False, "Docker inventory contains no running containers in scope")]
    return [*findings, Finding(True, f"Docker inventory: {len(containers)} container(s)"), *inspect_operators(containers)]
