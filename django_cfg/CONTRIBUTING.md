# Contributing to Django-CFG

The public contribution home is
[commandoperator/cmdop-djangocfg](https://github.com/commandoperator/cmdop-djangocfg).
Developers and coding agents outside the framework's canonical development
environment use this path regardless of where they work. No private checkout,
account, server, mailbox or internal agent tool is required.

## Issues

[Search existing issues](https://github.com/commandoperator/cmdop-djangocfg/issues)
first. Open an Issue for a bug, idea, general framework improvement,
documentation or practice request. Include:

- Exact installed PyPI `django-cfg` or npm `@djangocfg/*` package/version.
- Python/Django or Node/React/Next versions.
- Expected and actual behavior, minimal synthetic reproduction, impact.
- Proposed public API, compatibility concerns and regression test if known.

Example Python report: django-cfg version, Python and Django versions,
a synthetic config and an assertion for the failing operation.
Example npm report: @djangocfg/api version, Node and React versions,
a synthetic browser/session scenario and a focused regression test.
Separate observed measurements from a proposed cause or speedup.

## Pull requests

Fork the public repository, create a focused branch from its published
source, link the issue and include code, portable tests, documentation and
a changelog note where relevant. Flag breaking changes and state which
checks actually ran. Use the repository's public CI and documented
Python uv / frontend pnpm workflow, not obsolete Poetry or manual release
scripts. Do not bump release versions, publish packages or edit generated
release pointers. The public repository is a reviewed source projection;
maintainers review and reconcile accepted changes into canonical source,
run the canonical gates and publish through the authorized pipeline.
Where direct mirror merge is inappropriate, a PR is still a useful
patch proposal and contributor credit is preserved.

## Privacy and security

Never post credentials, cookies, real user/customer records, private
source, internal plans, private hostnames, local paths or sensitive
traces/screenshots. Use public interfaces and synthetic data. Report
vulnerabilities through private security reporting if enabled, or a
privately agreed maintainer contact, not a public issue.

## Follow-through

Maintainers acknowledge and deduplicate proposals, link their own
internal plan privately, and report the exact released package or
practice version and changelog before closing the originating Issue/PR.
A source commit is not a package release. Consumer projects verify
their own installed update. See the
[public practice contribution guide](https://github.com/commandoperator/cmdop-djangocfg-agents/blob/main/workflow/base/contributing-upstream.md)
and the [shared worktree lifecycle](https://github.com/commandoperator/cmdop-djangocfg-agents/blob/main/workflow/base/multi-agent-lanes.md).
