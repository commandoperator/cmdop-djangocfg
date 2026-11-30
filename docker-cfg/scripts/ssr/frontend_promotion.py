"""Prepare an immutable SSR runtime from accepted standalone artifacts.

Build-only boundary: no registry push, public routes, mutable source mounts,
Traefik changes or deployment. Retained assets are the exact immutable
Next static URL inventory, never an overlay of public or SSR server files.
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
import sys

from .frontend_build import (create_job, inventory, profile_env, require,
                                 run, sha, smoke_script)

SSR_APPS = {"docs", "demo"}


def verify_artifact(root, manifest, app):
    require(app in SSR_APPS, "Only standalone SSR profiles are supported")
    root, manifest = Path(root), Path(manifest)
    require(manifest.is_file() and not manifest.is_symlink(), "Expected an accepted artifact manifest")
    expected = json.loads(manifest.read_text())
    require(isinstance(expected, dict) and inventory(root) == expected,
            "Accepted artifact manifest differs")
    prefix = f"apps/{app}/.next/static/"
    require(f"apps/{app}/server.js" in expected, "Missing standalone server")
    require("sha256" in expected[f"apps/{app}/server.js"], "Server must be a regular file")
    require(any(n.startswith(prefix) for n in expected), "Missing immutable static assets")
    # A symlink into a different tree is not an independent immutable URL.
    for name, entry in expected.items():
        if name.startswith(prefix):
            require("sha256" in entry, "Static asset links refused")
        if prefix.startswith(name + "/"):
            require("link" not in entry, "Static parent links refused")
    return expected


def plan_union(primary, retained, app):
    require(app in SSR_APPS, "Only standalone SSR profiles are supported")
    prefix = f"apps/{app}/.next/static/"
    selected = {}
    for index, manifest in enumerate([primary, *retained]):
        for name, entry in sorted(manifest.items()):
            if not name.startswith(prefix):
                continue
            require("sha256" in entry, "Static asset links refused")
            if name in selected:
                require(selected[name][1]["sha256"] == entry["sha256"],
                        "Immutable asset URL collision: " + name)
            else:
                selected[name] = (index, entry)
    for name in selected:
        for parent in Path(name).parents:
            require(parent.as_posix() not in selected, "Static file/directory collision: " + name)
    return selected


def dockerfile(app, base):
    require(app in SSR_APPS, "Only standalone SSR profiles are supported")
    require(re.fullmatch(r"node@sha256:[0-9a-f]{64}", base) is not None,
            "Pin the reviewed Node runtime repository digest")
    health = "/healthz" if app == "demo" else "/"
    # No package manager, install, build command or customer runtime secrets.
    probe = (
        "fetch('http://127.0.0.1:3000" + health +
        "',{signal:AbortSignal.timeout(3000),redirect:'manual'})"
        ".then(r=>process.exit(r.status===200?0:1),()=>process.exit(1))"
    )
    return (
        f"FROM {base}\n"
        "WORKDIR /app\n"
        "COPY --chown=1000:1000 artifact/ /app/\n"
        "USER 1000:1000\n"
        "ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 NEXT_TELEMETRY_DISABLED=1\n"
        "EXPOSE 3000\n"
        "HEALTHCHECK --interval=5s --timeout=4s --start-period=15s --retries=3 CMD "
        + json.dumps(["node", "-e", probe]) + "\n"
        + "CMD " + json.dumps(["node", f"apps/{app}/server.js"]) + "\n"
    )


def prepare_context(root, manifest, retained, destination, *, app, base):
    """Verify every source, then copy only missing immutable assets.

    Build inputs are read-only by convention and checked again after staging.
    The selected SSR runtime and its public directory remain unchanged.
    """
    root, manifest, destination = map(Path, (root, manifest, destination))
    sources = [(root, manifest), *[(Path(a), Path(m)) for a, m in retained]]
    require(not destination.exists() and not destination.is_symlink(),
            "Use a new image build context")
    recipe = dockerfile(app, base)
    manifests = [verify_artifact(a, m, app) for a, m in sources]
    chosen = plan_union(manifests[0], manifests[1:], app)
    destination.mkdir(mode=0o700)
    artifact = destination / "artifact"
    shutil.copytree(root, artifact, symlinks=True)
    expected = dict(manifests[0])
    for name, (index, entry) in chosen.items():
        if index == 0:
            continue
        target = artifact / name
        require(not target.exists() and not target.is_symlink(), "Unexpected asset overlap")
        require(target.parent.resolve().is_relative_to(artifact.resolve()), "Escaping asset parent")
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(sources[index][0] / name, target)
        expected[name] = entry
    require(inventory(artifact) == expected, "Prepared runtime differs from accepted union")
    for (source, source_manifest), source_files in zip(sources, manifests):
        require(verify_artifact(source, source_manifest, app) == source_files,
                "Source changed during promotion")
    (destination / "Dockerfile").write_text(recipe)
    (destination / ".dockerignore").write_text("*\n!artifact/\n!artifact/**\n!Dockerfile\n")
    return {
        "schema_version": 1, "app": app, "base": base,
        "primary_manifest_sha256": sha(manifest),
        "retained_manifest_sha256": [sha(m) for _, m in sources[1:]],
        "static_urls": len(chosen),
        "retained_only_urls": sum(index > 0 for index, _ in chosen.values()),
        "files": expected, "dockerfile_sha256": sha(destination / "Dockerfile"),
        "deployment": False,
    }


def read_candidate(job, expected_sha, app):
    """Accept only the existing frontend-candidate's receipt and exact bytes.

    A receipt hash is an operator-selected local identity, not a signature.
    Do not infer the approved receipt from a mutable latest directory.
    """
    job = Path(job)
    require(job.is_absolute() and job.resolve(strict=True) == job
            and job.is_dir() and not job.is_symlink(), "Use an absolute candidate directory")
    info = job.stat()
    require(info.st_uid == os.getuid() and stat.S_IMODE(info.st_mode) == 0o700,
            "Candidate directory must be owner-private (0700)")
    require(re.fullmatch(r"[0-9a-f]{64}", expected_sha) is not None,
            "Pin the accepted receipt SHA256")
    p = job / "receipt.json"
    require(p.is_file() and not p.is_symlink(), "Missing candidate receipt")
    raw = p.read_bytes()
    require(hashlib.sha256(raw).hexdigest() == expected_sha, "Candidate receipt hash differs")
    r = json.loads(raw)
    require(isinstance(r, dict) and r.get("schema_version") == 1
            and r.get("app") == app and app in SSR_APPS and r.get("kind") == "standalone"
            and r.get("runtime_smoke") is True and r.get("deployment") is False,
            "Expected accepted standalone candidate for this app")
    require(re.fullmatch(r"[0-9a-f]{40}", r.get("source_commit", "")) is not None
            and re.fullmatch(r"sha256:[0-9a-f]{64}", r.get("runner_image", "")) is not None,
            "Missing exact source/runtime identity")
    source = job / "source.json"
    require(source.is_file() and not source.is_symlink()
            and sha(source) == r.get("source_manifest_sha256"),
            "Candidate source manifest differs")
    require(json.loads(source.read_text()).get("source_commit") == r["source_commit"],
            "Candidate source revision differs")
    env = r.get("public_env")
    require(isinstance(env, dict), "Missing candidate public environment")
    expected_env = (profile_env(app, env.get("NEXT_PUBLIC_API_URL"), env.get("NEXT_PUBLIC_SITE_URL"))
                    if app == "demo" else profile_env(app))
    require(env == expected_env, "Candidate public environment differs")
    require(isinstance(r.get("files"), dict) and inventory(job / "artifact") == r["files"],
            "Candidate artifact manifest differs")
    require(sha(p) == expected_sha, "Candidate receipt changed during validation")
    return r


# Compare all actual image files, including traced dependency links, to the
# prepared inventory, rather than trusting a successful docker build.
IMAGE_INVENTORY_JS = r"""
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const expected=JSON.parse(fs.readFileSync(0,'utf8')),seen=new Set();
function walk(dir,prefix=''){
  for(const name of fs.readdirSync(dir)){
    const file=path.join(dir,name),rel=prefix+name,s=fs.lstatSync(file);
    if(s.isDirectory()){walk(file,rel+'/');continue;}
    const e=expected[rel];
    if(!e)throw Error('Unexpected image entry: '+rel);
    if(s.isSymbolicLink()){
      if(e.link!==fs.readlinkSync(file))throw Error('Image link differs: '+rel);
    }else{
      if(!s.isFile()||s.size!==e.bytes||(s.mode&0o7777)!==e.mode||
        crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')!==e.sha256)
        throw Error('Image file differs: '+rel);
    }
    seen.add(rel);
  }
}
walk('/app');
if(seen.size!==Object.keys(expected).length)throw Error('Image inventory incomplete');
console.log('IMAGE_INVENTORY_OK '+seen.size);
"""


def image_probe(job, image, phase_name, entrypoint, args, *, stdin=None):
    identity = "dcfg-ssr-image-" + hashlib.sha256(str(job).encode()).hexdigest()[:16] + "-" + phase_name
    label = "com.djangocfg.frontend-image=" + job.name
    require(not run("docker", "ps", "-aq", "--filter", "name=^/" + identity + "$"),
            "Image probe container already exists")
    argv = ["docker", "run", "--rm", "--name", identity, "--label", label,
            "--pull", "never", "--network", "none", "--cap-drop", "ALL",
            "--security-opt", "no-new-privileges", "--read-only", "--cpus", "2",
            "--memory", "2g", "--memory-swap", "2g", "--pids-limit", "256",
            "--tmpfs", "/tmp:rw,exec,nosuid,nodev,size=256m,mode=1777",
            "--env", "HOME=/tmp", "--workdir", "/app", "--entrypoint", entrypoint]
    if stdin is not None:
        argv.append("-i")
    argv += [image, *args]
    try:
        with (job / (phase_name + ".log")).open("x") as out:
            result = subprocess.run(argv, input=stdin, text=True, stdout=out,
                                    stderr=subprocess.STDOUT, timeout=180)
        require(result.returncode == 0, "Image probe failed: " + phase_name)
    finally:
        ids = run("docker", "ps", "-aq", "--filter", "name=^/" + identity + "$",
                  "--filter", "label=" + label).splitlines()
        if len(ids) == 1:
            run("docker", "rm", "-f", ids[0])
    print("FRONTEND_IMAGE_PHASE_OK", phase_name, flush=True)


def build_image(args):
    require(sys.platform.startswith("linux"), "Use the authorized Linux build host")
    recipe = dockerfile(args.app, args.base)
    inputs = [(Path(args.candidate_dir), args.receipt_sha256),
              *[(Path(p), h) for p, h in args.retain]]
    require(len({p for p, _ in inputs}) == len(inputs), "Duplicate candidate input")
    job = Path(args.work_dir)
    for p, _ in inputs:
        require(not job.is_relative_to(p) and not p.is_relative_to(job),
                "Image job and candidate inputs must not overlap")
    receipts = [read_candidate(p, h, args.app) for p, h in inputs]
    primary = receipts[0]
    require(all(r["public_env"] == primary["public_env"] for r in receipts),
            "Retained candidates have different public origins/profile")
    base_id = run("docker", "image", "inspect", args.base, "--format", "{{.Id}}")
    require(base_id == primary["runner_image"],
            "Base differs from the accepted runtime smoke image")
    job = create_job(job, args.storage_mount, base_id, base_id)
    manifests = []
    for i, ((p, _), receipt) in enumerate(zip(inputs, receipts)):
        m = job / f"input-{i}-manifest.json"
        m.write_text(json.dumps(receipt["files"], sort_keys=True) + "\n")
        manifests.append((p / "artifact", m))
    ctx = job / "context"
    result = prepare_context(*manifests[0], manifests[1:], ctx, app=args.app, base=args.base)
    require((ctx / "Dockerfile").read_text() == recipe, "Runtime recipe differs")
    require(all(sha(p / "receipt.json") == h for p, h in inputs),
            "Candidate receipts changed during preparation")
    tag = ("djangocfg-ssr-local-" + args.app + ":" + primary["source_commit"][:12] + "-"
           + hashlib.sha256(str(job).encode()).hexdigest()[:12])
    require(not run("docker", "image", "ls", "-q", tag), "Image tag already exists")
    iid = job / "image.iid"
    with (job / "build.log").open("x") as out:
        built = subprocess.run(["docker", "build", "--network", "none", "--pull=false",
                                "--iidfile", str(iid), "-t", tag, str(ctx)],
                               stdout=out, stderr=subprocess.STDOUT, timeout=600)
    require(built.returncode == 0, "Local SSR image build failed")
    image = iid.read_text().strip()
    require(re.fullmatch(r"sha256:[0-9a-f]{64}", image) is not None
            and run("docker", "image", "inspect", tag, "--format", "{{.Id}}") == image,
            "Built image identity differs")
    require(run("docker", "image", "inspect", image, "--format", "{{.Config.User}}") == "1000:1000",
            "Runtime image must be non-root")
    image_probe(job, image, "inventory", "node", ["-e", IMAGE_INVENTORY_JS],
                stdin=json.dumps(result["files"]))
    image_probe(job, image, "smoke", "/bin/sh",
                ["-ec", smoke_script(args.app, primary["public_env"])])
    require(inventory(ctx / "artifact") == result["files"], "Build context changed")
    result.update({"source_commit": primary["source_commit"], "public_env": primary["public_env"],
                   "candidate_receipt_sha256": inputs[0][1],
                   "retained_receipt_sha256": [h for _, h in inputs[1:]],
                   "image_id": image, "local_tag": tag, "runner_image": base_id,
                   "image_inventory_verified": True, "runtime_smoke": True,
                   "publication": False, "deployment": False})
    tmp = job / "receipt.tmp"
    with tmp.open("x") as stream:
        stream.write(json.dumps(result, sort_keys=True, indent=2) + "\n")
        stream.flush()
        os.fsync(stream.fileno())
    tmp.rename(job / "receipt.json")
    fd = os.open(job, os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)
    print("FRONTEND_IMAGE_READY", image, sha(job / "receipt.json"), flush=True)


def configure_parser(parser):
    parser.add_argument("--app", choices=sorted(SSR_APPS), required=True)
    parser.add_argument("--candidate-dir", type=Path, required=True)
    parser.add_argument("--receipt-sha256", required=True)
    parser.add_argument("--retain", nargs=2, action="append", default=[],
                        metavar=("CANDIDATE_DIR", "RECEIPT_SHA256"))
    parser.add_argument("--work-dir", type=Path, required=True)
    parser.add_argument("--storage-mount", type=Path, required=True)
    parser.add_argument("--base", required=True, help="Accepted local node@sha256 repository digest")


def execute(args):
    try:
        build_image(args)
    except (ValueError, OSError, KeyError, TypeError, subprocess.SubprocessError) as exc:
        raise SystemExit(str(exc)) from None
    return 0
