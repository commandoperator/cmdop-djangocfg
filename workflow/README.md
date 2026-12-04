# Team development workflow

The canonical [shared lane lifecycle](https://github.com/commandoperator/cmdop-djangocfg-agents/blob/main/workflow/base/multi-agent-lanes.md)
defines the default: one owning plan and writer claim, at most three
active checkouts including primary, linked worktrees and read-only
admission/audit. Use the current practice's lane-status and lane-admit
targets. Do not create an independent clone for each ordinary task.

The portable Python/Git scripts shipped here are retained for an explicitly
approved isolated-checkout workflow: separate Git database, no inherited
remote, exact base SHA and non-overlapping paths, integration by the
authorized owner. See [PARALLEL.md](PARALLEL.md) for that legacy isolation
contract. This exception still counts toward capacity and needs an
owner, expiry, storage budget and backup strategy. Do not silently
convert a security boundary to shared repository credentials.

Inspect existing claims without mutation:

    python3 workflow/coord.py status
    python3 workflow/lanes.py status

The scripts do not launch AI agents, grant credentials, run tests,
merge or deploy. Plans own task state. Record the next approved step in
[CURRENT.md](CURRENT.md) if using this isolated workflow.
The local `runtime/` directory is ignored; never commit credentials,
private identities or receipts with customer data.
