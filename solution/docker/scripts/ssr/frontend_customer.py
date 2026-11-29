"""Build the canonical customer frontend workspace using the shared SSR engine.

This build-only entry point operates on committed files from the customer's
actual Git root. No private publisher, enrollment, deployment or DNS changes.
"""
from __future__ import annotations

import argparse
from pathlib import Path
import re

from . import frontend_build, frontend_promotion, solution_tree
from .source_gate import _in_docs, _scan_bytes, contains_credential_shape

SOURCE = "solution/projects"


def source_snapshot(root, expected, job):
    root = Path(root).resolve(strict=True)
    require = frontend_build.require
    require(re.fullmatch(r"[0-9a-f]{40}", expected) is not None,
            "Use full source SHA")
    require(frontend_build.run("git", "-C", str(root), "rev-parse", "--show-toplevel") == str(root),
            "Use the actual customer Git root")
    require(frontend_build.run("git", "-C", str(root), "rev-parse", "HEAD") == expected,
            "Source HEAD differs")
    require(not frontend_build.run("git", "-C", str(root), "status", "--porcelain",
                                   "--untracked-files=all", "--", SOURCE + "/frontend"),
            "Customer frontend has uncommitted changes")
    require(not Path(job).resolve().is_relative_to(root),
            "Keep candidate state outside the customer Git checkout")
    required = {n for n in solution_tree.REQUIRED if n.startswith("frontend/")}
    entries = solution_tree.read_tree(root, expected, SOURCE, trees=("frontend",), required=required)
    solution_tree.check_workspace(entries)
    hits = []
    for name, entry in entries.items():
        # No private project configuration in this portable adapter.
        require(not contains_credential_shape(entry.data),
                "Credential-shaped source content refused: " + name)
        _scan_bytes(Path(name), entry.data, hits,
                    in_docs=_in_docs(Path(name)) or name.startswith("frontend/apps/docs/content/"))
    require(not hits, "Source secret gate rejected customer frontend")
    return frontend_build.write_snapshot(root, expected, job, entries)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    candidate = sub.add_parser("candidate", help="build a verified committed workspace candidate")
    frontend_build.configure_parser(candidate, root=Path.cwd())
    image = sub.add_parser("image", help="build a verified local SSR image from accepted receipts")
    frontend_promotion.configure_parser(image)
    args = parser.parse_args()
    if args.command == "candidate":
        root = Path(args.root).resolve(strict=True)
        # Refuse the forbidden state location before the build creates it.
        frontend_build.require(not Path(args.work_dir).resolve().is_relative_to(root),
                               "Keep candidate state outside the customer Git checkout")
        return frontend_build.execute(args, source_snapshot)
    return frontend_promotion.execute(args)


if __name__ == "__main__":
    raise SystemExit(main())
