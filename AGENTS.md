# Project agent instructions

Start with [the shared practice](https://github.com/commandoperator/cmdop-djangocfg-agents/blob/main/AGENTS.md)
and the [three-worktree lifecycle](https://github.com/commandoperator/cmdop-djangocfg-agents/blob/main/workflow/base/multi-agent-lanes.md).
Use the project's owning plan and one writer claim, at most three active
checkouts including the primary. Prefer linked Git worktrees on the
trusted canonical repository; reuse an eligible lane before opening one.
The integration owner controls shared services, migrations and publication.

[workflow/README.md](workflow/README.md) explains the optional portable
workflow tools. Its older credential-isolated clone workflow is an
explicit isolation exception, not the default way to create a task lane.
Do not weaken a credential boundary to convert an isolated task to a
shared worktree. No tool launches an agent or grants deployment authority.

The practice lives at `@agents`, a submodule on a release tag. Start
with `git submodule update --init @agents`, then the project's generated
`@workflow/INDEX.md` and current practice status. Keep custom project facts
in the custom layer, not in the shared copy.

Outside the framework's canonical development environment, use the
[public Issues/PR contribution path](CONTRIBUTING.md) for Python, npm and
practice improvements. No private infrastructure is needed.
