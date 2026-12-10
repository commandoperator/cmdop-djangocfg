"""Shared build-only frontend candidate engine for reviewed Git snapshots.

No deploy, route change, registry publication or Git push.
The caller owns source selection; the build engine owns artifact acceptance.
"""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
from urllib.parse import urlsplit

from .solution_tree import validate_path

APP = "apps/docs"  # backward-compatible standalone stage default
PROFILES = {
    "docs": {"kind": "standalone", "memory": "10g", "heap": 8192},
    "demo": {"kind": "standalone", "memory": "8g", "heap": 6144},
    "storybook": {"kind": "static", "memory": "8g", "heap": 6144},
}
PNPM = "9.15.4"
RESERVE = 30 * 1024**3


def require(ok, message):
    if not ok:
        raise ValueError(message)


def run(*args, timeout=60):
    return subprocess.check_output(args, text=True, timeout=timeout).strip()


def sha(path):
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()


def inventory(root):
    root = Path(root)
    require(root.is_dir() and not root.is_symlink(), "Expected ordinary artifact root")
    root = root.resolve()
    result = {}
    for current, dirs, files in os.walk(root, followlinks=False):
        for name in sorted(dirs + files):
            p = Path(current) / name
            rel = p.relative_to(root).as_posix()
            require(name not in {".git", ".npmrc", ".netrc", ".ssh", ".secrets", "private.env"}
                    and not name.startswith(".env")
                    and not any(ord(c) < 32 for c in rel), "Private artifact path: " + rel)
            mode = p.lstat().st_mode
            if stat.S_ISLNK(mode):
                dest = os.readlink(p)
                require(not Path(dest).is_absolute(), "Absolute artifact link: " + rel)
                try:
                    target = p.resolve(strict=True)
                except (OSError, RuntimeError):
                    raise ValueError("Broken artifact link: " + rel) from None
                require(target.is_relative_to(root), "Escaping artifact link: " + rel)
                require(target.is_file() or target.is_dir(), "Nonregular artifact link: " + rel)
                result[rel] = {"link": dest}
            elif stat.S_ISREG(mode):
                result[rel] = {"sha256": sha(p), "mode": stat.S_IMODE(mode), "bytes": p.stat().st_size}
            elif not stat.S_ISDIR(mode):
                raise ValueError("Nonregular artifact member: " + rel)
    return result


def stage(standalone, static, public, destination, *, app="docs"):
    standalone, static, public, destination = map(Path, (standalone, static, public, destination))
    require(not destination.exists() and not destination.is_symlink(), "Use a new artifact directory")
    require(app in PROFILES and PROFILES[app]["kind"] == "standalone", "Unknown standalone profile")
    app_dir = "apps/" + app
    require((standalone / app_dir / "server.js").is_file(), "Missing traced app server")
    for p in (standalone, static):
        inventory(p)
    inputs = [(static, app_dir + "/.next/static")]
    if public.exists() or public.is_symlink():
        inventory(public)
        inputs.append((public, app_dir + "/public"))
    shutil.copytree(standalone, destination, symlinks=True)
    for src, rel in inputs:
        target = destination / rel
        require(not target.exists() and not target.is_symlink(), "Unexpected traced output overlap")
        require(target.parent.resolve().is_relative_to(destination.resolve()), "Escaping artifact parent")
        shutil.copytree(src, target, symlinks=True)
    files = inventory(destination)
    require(app_dir + "/server.js" in files and any(n.startswith(app_dir + "/.next/static/") for n in files),
            "Incomplete standalone artifact")
    return files


def stage_static(source, destination):
    source, destination = map(Path, (source, destination))
    require(not destination.exists() and not destination.is_symlink(), "Use a new artifact directory")
    files = inventory(source)
    require(all("sha256" in entry for entry in files.values()), "Static artifact links refused")
    require({"index.html", "iframe.html", "index.json"}.issubset(files), "Incomplete Storybook export")
    entries = json.loads((source / "index.json").read_text()).get("entries")
    require(isinstance(entries, dict) and bool(entries), "Empty Storybook story index")
    shutil.copytree(source, destination, symlinks=False)
    require(inventory(destination) == files, "Static artifact copy differs")
    return files


def public_origin(value):
    require(isinstance(value, str) and value == value.strip() and
            not any(ord(c) < 33 for c in value), "Explicit public origin required")
    try:
        url = urlsplit(value)
        host, port = url.hostname, url.port
    except ValueError:
        raise ValueError("Invalid public origin") from None
    require(url.scheme in {"http", "https"} and host and
            not url.username and not url.password and "@" not in url.netloc
            and url.path in ("", "/") and not url.query and not url.fragment
            and "?" not in value and "#" not in value
            and (port is None or port > 0), "Use an origin without credentials, path or query")
    require(re.fullmatch(r"[A-Za-z0-9.-]+", host) or host == "::1", "Invalid origin host")
    require(url.scheme == "https" or host in ("127.0.0.1", "localhost", "::1"),
            "Non-loopback public origins require HTTPS")
    return value.rstrip("/")


def profile_env(app, api_origin=None, site_origin=None):
    require(app in PROFILES, "Unknown frontend profile")
    if app == "demo":
        return {"NEXT_PUBLIC_API_URL": public_origin(api_origin),
                "NEXT_PUBLIC_SITE_URL": public_origin(site_origin),
                "NEXT_PUBLIC_STATIC_BUILD": "false", "NEXT_PUBLIC_SSO": "false"}
    require(api_origin is None and site_origin is None, "API/site origins belong to demo profile")
    return {}


def build_script(app):
    require(app in PROFILES, "Unknown frontend profile")
    common = """PNPM=/job/toolchain/node_modules/pnpm/bin/pnpm.cjs
export PATH="/job/toolchain/node_modules/.bin:$PATH"
export TURBO_TELEMETRY_DISABLED=1
export NODE_ENV=production
"""
    profile = PROFILES[app]
    common += "export NODE_OPTIONS=--max-old-space-size=" + str(profile["heap"]) + "\n"
    if app != "docs":
        # Turbo resolves the existing dependency graph, not a second Python list.
        common += (
            'node "$PNPM" exec turbo run build --filter=@djangocfg/' + app +
            '^... --concurrency=1 --cache-dir=/job/turbo-cache --dry=json > /job/turbo-graph.json\n'
            'node "$PNPM" exec turbo run build --filter=@djangocfg/' + app +
            '^... --concurrency=1 --cache-dir=/job/turbo-cache\n'
        )
    common += "cd apps/" + app + "\n"
    common += 'node "$PNPM" check\n'
    if app == "docs":
        common += 'node "$PNPM" check:links\nnode "$PNPM" sitemap\n'
    if profile["kind"] == "standalone":
        return common + 'BUILD_STANDALONE=1 node "$PNPM" exec next build --webpack\n'
    return common + 'node "$PNPM" run build:review\n'


def create_job(job, mount, builder, runner):
    require(os.name == "posix" and os.getuid() != 0, "Use authorized non-root Linux operator")
    job, mount = Path(job), Path(mount).resolve(strict=True)
    require(job.is_absolute() and job.parent.resolve(strict=True) == job.parent,
            "Use absolute non-symlink work path")
    info = job.parent.stat()
    require(info.st_uid == os.getuid() and stat.S_IMODE(info.st_mode) == 0o700,
            "Candidate parent must be owner-private (0700)")
    require(mount != Path("/") and run("findmnt", "-T", str(job.parent), "-n", "-o", "TARGET") == str(mount),
            "Candidate must use approved non-system mount")
    context = run("docker", "context", "show")
    endpoint = run("docker", "context", "inspect", context, "--format", "{{.Endpoints.docker.Host}}")
    if not os.environ.get("DOCKER_CONTEXT"):
        endpoint = os.environ.get("DOCKER_HOST", endpoint)
    require(endpoint.startswith("unix://"), "Local Docker daemon required")
    docker_root = Path(run("docker", "info", "--format", "{{.DockerRootDir}}"))
    for path in (job.parent, docker_root):
        require(shutil.disk_usage(path).free >= RESERVE, "Insufficient disk reserve")
    for image in (builder, runner):
        require(re.fullmatch(r"sha256:[0-9a-f]{64}", image), "Pin exact local image ID, not a tag")
        require(run("docker", "image", "inspect", image, "--format", "{{.Id}}") == image,
                "Local image identity differs")
    job.mkdir(mode=0o700)
    return job




def write_snapshot(root, expected, job, entries):
    """Materialize only the selected committed, reviewed entries."""
    require(re.fullmatch(r"[0-9a-f]{40}", expected), "Use full source SHA")
    require(run("git", "-C", str(root), "rev-parse", "HEAD") == expected, "Source HEAD differs")
    target = job / "source"
    target.mkdir()
    for name, entry in entries.items():
        dest = target / validate_path(name)
        dest.parent.mkdir(parents=True, exist_ok=True)
        with dest.open("xb") as stream:
            stream.write(entry.data)
        dest.chmod(0o755 if entry.mode == "100755" else 0o644)
    manifest = {n: {"sha256": hashlib.sha256(e.data).hexdigest(), "mode": e.mode}
                for n, e in sorted(entries.items())}
    require(all(sha(target / n) == v["sha256"] for n, v in manifest.items()), "Source copy differs")
    require(run("git", "-C", str(root), "rev-parse", "HEAD") == expected, "Source changed during snapshot")
    (job / "source.json").write_text(json.dumps({"source_commit": expected, "files": manifest}, indent=2) + "\n")
    return target / "frontend"


def phase(job, image, name, script, *, network, cpus, memory, timeout, artifact=False, env=None):
    identity = "dcfg-candidate-" + hashlib.sha256(str(job).encode()).hexdigest()[:12] + "-" + name
    require(not run("docker", "ps", "-aq", "--filter", "name=^/" + identity + "$"),
            "Candidate container already exists")
    mount = f"type=bind,src={job / 'artifact'},dst=/app,readonly" if artifact else f"type=bind,src={job},dst=/job"
    argv = ["docker", "run", "--rm", "--name", identity, "--label",
            "com.djangocfg.frontend-candidate=" + job.name, "--pull", "never",
            "--network", network, "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
            "--read-only", "--cpus", str(cpus), "--memory", memory, "--memory-swap", memory,
            "--pids-limit", "512", "--user", f"{os.getuid()}:{os.getgid()}",
            "--tmpfs", "/tmp:rw,exec,nosuid,nodev,size=1g,mode=1777",
            "--env", "HOME=/tmp", "--env", "CI=1", "--env", "NEXT_TELEMETRY_DISABLED=1",
            "--env", "GIT_CONFIG_GLOBAL=/dev/null", "--env", "GIT_CONFIG_NOSYSTEM=1",
            *[arg for key, value in sorted((env or {}).items()) for arg in ("--env", key + "=" + value)],
            "--mount", mount, "--workdir", "/app" if artifact else "/job/source/frontend",
            "--entrypoint", "/bin/sh", image, "-ec", script]
    try:
        with (job / (name + ".log")).open("x") as out:
            result = subprocess.run(argv, stdout=out, stderr=subprocess.STDOUT, timeout=timeout)
    except subprocess.TimeoutExpired:
        # Only reconcile our exact labelled disposable container; never touch
        # another release or live service with a similar name.
        ids = run("docker", "ps", "-aq", "--filter", "name=^/" + identity + "$",
                  "--filter", "label=com.djangocfg.frontend-candidate=" + job.name).splitlines()
        if len(ids) == 1:
            run("docker", "rm", "-f", ids[0])
        raise
    require(result.returncode == 0, "Candidate phase failed: " + name)
    print("CANDIDATE_PHASE_OK", name, flush=True)


# Only a local smoke harness for a static export, not a production HTTP server.
STATIC_SMOKE_SERVER = """
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const base = '/app';
http.createServer((req, res) => {
  try {
    if (!['GET','HEAD'].includes(req.method)) {res.writeHead(405);res.end();return;}
    const url = new URL(req.url, 'http://localhost');
    const target = path.resolve(base, '.'+decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!target.startsWith(base+'/') || !fs.statSync(target).isFile()) throw Error('missing');
    res.writeHead(200, {'Content-Length':fs.statSync(target).size});
    if(req.method==='HEAD')res.end();else fs.createReadStream(target).pipe(res);
  }catch{res.writeHead(404);res.end();}
}).listen(3778,'127.0.0.1');
"""

def smoke_script(app, env):
    require(app in PROFILES, "Unknown frontend profile")
    if PROFILES[app]["kind"] == "static":
        server = "node <<'SERVER' >/tmp/server.log 2>&1 &\n" + STATIC_SMOKE_SERVER + "\nSERVER\n"
        checks = [["/", "storybook"], ["/iframe.html", "storybook"], ["/index.json", "entries"]]
        asset_root = "/app"
    else:
        server = "node apps/" + app + "/server.js >/tmp/server.log 2>&1 &\n"
        asset_root = "/app/apps/" + app + "/.next"
        if app == "docs":
            checks = [["/", "Run the full stack"], ["/devops", "CI/CD/OP"],
                      ["/devops/quick-start", "canonical_launcher.py"], ["/devops/ci-cd", "CI/CD"],
                      ["/guides/docker/development", "/devops/quick-start"],
                      ["/updates/releases/v2-4-115", "2.4.115"], ["/sitemap.xml", "/devops/quick-start"],
                      ["/llms.txt", "/devops/quick-start"]]
        else:
            checks = [["/en", "djangocfg demo"], ["/en/auth", "djangocfg demo"],
                      ["/ru", "djangocfg demo"], ["/en/legal/privacy", "Privacy Policy"]]
    return (
        "export NODE_ENV=production HOSTNAME=127.0.0.1 PORT=3778\n" + server +
        """server=$!
trap 'rc=$?; kill "$server" 2>/dev/null || true; wait "$server" 2>/dev/null || true; if test "$rc" -ne 0; then tail -n 30 /tmp/server.log >&2; fi; exit "$rc"' EXIT
trap 'exit 1' INT TERM
node <<'NODE'
""" +
        "const app=" + json.dumps(app) + ";\nconst checks=" + json.dumps(checks) +
        ";\nconst assetRoot=" + json.dumps(asset_root) + ";\n" +
        "const expectedApi=" + json.dumps(env.get("NEXT_PUBLIC_API_URL")) + ";\n" +
        r"""
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const origin='http://127.0.0.1:3778';
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
(async()=>{
  for(let i=0;i<45;i++){
    try{const r=await fetch(origin+(app==='demo'?'/healthz':'/'),{redirect:'manual',signal:AbortSignal.timeout(2000)});if(r.ok)break;}catch{}
    if(i===44)throw Error('Candidate server not ready');
    await new Promise(r=>setTimeout(r,1000));
  }
  const pages=[];
  for(const [route,marker] of checks){
    const r=await fetch(origin+route,{headers:{'Accept-Language':'en'},signal:AbortSignal.timeout(20000)});
    const html=await r.text();
    if(!r.ok||!html.toLowerCase().includes(marker.toLowerCase()))throw Error('Readback failed: '+route);
    pages.push([route,html]);
    console.log('HTTP_OK '+route);
  }
  // Confirm an actual referenced JS/CSS asset, not merely a server status.
  let verified=false;
  for(const [route,html] of pages){
    const refs=html.matchAll(/(?:src|href)=["']([^"']+\.(?:js|css)(?:\?[^"']*)?)["']/g);
    for(const m of refs){
      const u=new URL(m[1],origin+route);
      if(u.origin!==origin)continue;
      let local;
      if(app==='storybook')local=path.resolve(assetRoot,'.'+u.pathname);
      else if(u.pathname.startsWith('/_next/static/'))local=path.resolve(assetRoot,'.'+u.pathname.slice(6));
      else continue;
      if(!local.startsWith(assetRoot+'/')||!fs.existsSync(local)||!fs.statSync(local).isFile())continue;
      const r=await fetch(u,{signal:AbortSignal.timeout(20000)});
      if(!r.ok||digest(Buffer.from(await r.arrayBuffer()))!==digest(fs.readFileSync(local)))throw Error('Referenced asset differs');
      console.log('ASSET_OK '+u.pathname);verified=true;break;
    }
    if(verified)break;
  }
  if(!verified)throw Error('No referenced local JS/CSS asset verified');
  if(app==='storybook'){
    const index=JSON.parse(pages.find(x=>x[0]==='/index.json')[1]);
    const entries=Object.values(index.entries||{});
    const story=entries.find(e=>e.type==='story'&&e.title==='_smoke/Smoke'&&e.name==='Default');
    if(!story||entries.length<2)throw Error('Missing canonical smoke story');
    const r=await fetch(origin+'/iframe.html?id='+encodeURIComponent(story.id));
    if(!r.ok)throw Error('Story iframe unavailable');
    console.log('STORY_INDEX_OK '+entries.length+' '+story.id);
  }
  if(app==='demo'){
    const health=await fetch(origin+'/healthz',{redirect:'manual'});
    const healthBody=await health.json();
    if(health.status!==200||healthBody.service!=='djangocfg-demo')throw Error('Nonlocalized health route failed');
    console.log('DEMO_HEALTH_OK');
    const root=await fetch(origin+'/',{redirect:'manual',headers:{'Accept-Language':'en'}});
    if(![307,308].includes(root.status)||new URL(root.headers.get('location'),origin).pathname!=='/en')throw Error('Default locale root redirect failed');
    const prefixed=await fetch(origin+'/en',{redirect:'manual',headers:{'Accept-Language':'en'}});
    if(prefixed.status!==200)throw Error('Canonical English page failed');
    const auth=await fetch(origin+'/auth?candidate=fixture',{redirect:'manual',headers:{'Accept-Language':'en'}});
    const authTarget=new URL(auth.headers.get('location')||'/',origin);
    if(![307,308].includes(auth.status)||authTarget.pathname!=='/en/auth'||authTarget.searchParams.get('candidate')!=='fixture')throw Error('Auth entry redirect or query preservation failed');
    if(!/<html[^>]*lang="ru"/i.test(pages.find(x=>x[0]==='/ru')[1]))throw Error('Russian locale not rendered');
    console.log('DEMO_LOCALE_OK');
    // The origin is a build-time client setting, not a runtime secret.
    const dir=path.join(assetRoot,'static');
    const files=fs.readdirSync(dir,{recursive:true}).filter(n=>n.endsWith('.js'));
    if(!files.some(n=>fs.readFileSync(path.join(dir,n),'utf8').includes(expectedApi)))throw Error('Expected API origin absent from emitted JS');
    console.log('API_BUILD_ORIGIN_OK');
  }
})().catch(e=>{console.error(e.message);process.exitCode=1});
NODE
""")


def storybook_review(app, reference):
    """Record the owner's existing explicit review decision, not new authority."""
    if app != "storybook":
        require(reference is None, "Frozen Storybook review reference is only for Storybook")
        return None
    require(isinstance(reference, str) and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._/-]{0,159}", reference)
            and all(part not in ("", ".", "..") for part in reference.split("/")),
            "Storybook static build requires --storybook-review (owner-approved frozen interactive review reference)")
    return reference


def build(args, source_snapshot):
    app_name = args.app
    review = storybook_review(app_name, getattr(args, "storybook_review", None))
    env = profile_env(app_name, args.api_origin, args.site_origin)
    build_env = {**env, "STORYBOOK_REVIEW_REF": review} if review else env
    profile = PROFILES[app_name]
    job = create_job(args.work_dir, args.storage_mount, args.builder_image, args.runner_image)
    source = source_snapshot(Path(args.root).resolve(strict=True), args.expected_head, job)
    lock = source / "pnpm-lock.yaml"
    lock_sha = sha(lock)
    require(json.loads((source / "package.json").read_text())["packageManager"] == "pnpm@" + PNPM,
            "Project toolchain pin differs")
    phase(job, args.builder_image, "source", """
git init -q
git add -f -- .
git -c user.name='Frontend candidate' -c user.email=fixture@example.invalid -c core.hooksPath=/dev/null commit -qm 'Frontend candidate inputs'
""", network="none", cpus=1, memory="512m", timeout=120)
    phase(job, args.builder_image, "deps", """
node --version
npm install --prefix /job/toolchain --ignore-scripts --no-audit --no-fund --no-package-lock --save=false --registry https://registry.npmjs.org pnpm@9.15.4
PNPM=/job/toolchain/node_modules/pnpm/bin/pnpm.cjs
test "$(node "$PNPM" --version)" = 9.15.4
node "$PNPM" install --frozen-lockfile --store-dir /job/pnpm-store --registry https://registry.npmjs.org
""", network="bridge", cpus=2, memory="6g", timeout=1200)
    require(sha(lock) == lock_sha, "Frozen dependency lock changed")
    require(not run("git", "-C", str(source), "diff", "--name-only"), "Dependency install changed tracked source")
    phase(job, args.builder_image, "build", build_script(app_name),
          network="none", cpus=4, memory=profile["memory"], timeout=1200, env=build_env)
    require(sha(lock) == lock_sha, "Build changed dependency lock")
    changed = set(run("git", "-C", str(source), "diff", "--name-only").splitlines())
    allowed = {APP + "/public/" + n for n in ("sitemap.xml", "robots.txt", "llms.txt")} if app_name == "docs" else set()
    require(changed <= allowed, "Build changed non-generated tracked source: " + ", ".join(sorted(changed - allowed)))
    app = source / "apps" / app_name
    if profile["kind"] == "standalone":
        files = stage(app / ".next/standalone", app / ".next/static", app / "public", job / "artifact", app=app_name)
    else:
        files = stage_static(app / "storybook-static", job / "artifact")
    phase(job, args.runner_image, "smoke", smoke_script(app_name, env), network="none",
          cpus=2, memory="2g", timeout=180, artifact=True)
    require(inventory(job / "artifact") == files, "Artifact changed during smoke")
    result = {"schema_version": 1, "app": app_name, "kind": profile["kind"], "public_env": env, "source_commit": args.expected_head,
              "source_manifest_sha256": sha(job / "source.json"), "lock_sha256": lock_sha,
              "builder_code_sha256": sha(Path(__file__)), "generated_source_paths": sorted(changed),
              "pnpm": PNPM, "builder_image": args.builder_image, "runner_image": args.runner_image,
              "files": files, "runtime_smoke": True, "deployment": False}
    if review is not None:
        result["storybook_review_ref"] = review
    tmp = job / "receipt.tmp"
    tmp.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n")
    tmp.rename(job / "receipt.json")
    print("FRONTEND_CANDIDATE_READY", sha(job / "receipt.json"), len(files), flush=True)


def configure_parser(parser, *, root):
    parser.add_argument("--app", choices=sorted(PROFILES), default="docs")
    parser.add_argument("--storybook-review", help="owner-approved frozen interactive review reference; required for Storybook only")
    parser.add_argument("--api-origin", help="Explicit demo browser API origin")
    parser.add_argument("--site-origin", help="Explicit demo browser site origin")
    parser.add_argument("--root", type=Path, default=root)
    parser.add_argument("--expected-head", required=True)
    parser.add_argument("--work-dir", type=Path, required=True)
    parser.add_argument("--storage-mount", type=Path, required=True)
    parser.add_argument("--builder-image", required=True)
    parser.add_argument("--runner-image", required=True)


def execute(args, source_snapshot):
    try:
        build(args, source_snapshot)
    except (ValueError, OSError, subprocess.SubprocessError) as exc:
        raise SystemExit(str(exc)) from None
    return 0
