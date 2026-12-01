---
title: Framework updates and change requests
status: current
version: "1.0"
audience: django, frontend, agents, maintainers
last_reviewed: 2026-12-01
---

# Framework updates and change requests

Every project builds on one framework release and never edits the framework in
place. Changes flow one way: **into the framework source by a change request,
out to every project by a release.** No step needs a person's own computer:
an agent on the build host can do all of it except the release itself.

## One source of truth per thing

| Thing | Source of truth | A project holds |
|---|---|---|
| Python package | the framework source repository | a pinned version in its lock file |
| `@djangocfg/*` packages | the framework source repository | pinned versions in its `package.json`/lock |
| Workflow base and shared rules | the framework source (`@workflow/base`, `@rules`) | a vendored copy plus `@workflow/practice.lock` |
| Reference app, Storybook workbench, Docker workspace | the framework source (`docker-cfg/`) | its own app built from them |
| Brand, data, hosts, release steps | the project | `@workflow/custom/`, `@rules/custom/` |

The public repository is **generated** from the source on every release. It is
read-only: a pull request against it is a proposal that a maintainer carries
into the source, never a merge.

## Taking a release

1. Read the release notes (`CHANGELOG.md`) for breaking changes and the
   steps they name (migrations, codegen).
2. Python: upgrade the one package in the lock (`uv lock --upgrade-package
   django-cfg`), run migrations and codegen if the notes say so.
3. Frontend: bump the `@djangocfg/*` line together (one version line), and the
   Storybook/Vitest/Playwright line when the workbench moved.
4. Practice: `node <release>/workflow/base/practice.mjs sync --kind ... --project .`
   from the release's `workflow/base`, review the diff, commit it with the lock.
5. Gates once, on the build host: type-check, tests, the story suite,
   `practice.mjs check`. Then the project's own deploy steps.

One project goes first; the others follow once it is green.

## Proposing a change

When the framework is the right owner (a bug, a missing prop, a rule, a
workbench script, a lesson):

1. **Branch the framework source** on the build host (`<project>/<topic>`),
   never the vendored copy or `node_modules`.
2. **Make the change complete:** code, tests, docs and a `CHANGELOG`
   `[Unreleased]` line in the same commit; neutral wording (no product, host,
   path or person).
3. **Open a merge request** with: what the project needed, the change, how it
   was verified, and the project's own check that proves it (a story, a test).
4. **Meanwhile** the project may carry a narrow local workaround in its own code
   or `@rules/custom/`, marked with the merge request link and removed when the
   release lands. Never patch a vendored file: `practice.mjs check` fails.
5. **Maintainers** review, merge and release; the project takes the release
   (above) and deletes its workaround.

Several projects needing the same change share one merge request: comment on
it, do not open a second.

## What never happens

- Editing `@workflow/base`, `@rules/shared` or a package in `node_modules`.
- Copying a framework file into the project to change it.
- A project releasing or publishing the framework.
- Waiting for a person to forward files: everything above runs on the build
  host.

## One command

`make update` (from `custom-template/Makefile.practice`) takes a release: the
Python lock, the `@djangocfg/*` packages where the project has a frontend, the
practice sync and its check. Review the diff, run the gates once, commit.
