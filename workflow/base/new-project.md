# Starting a project

Each step ends with its check.

1. **Workspace.** Start from the Django-CFG Docker workspace on the build host;
   the checkout lives there. *Check:* the toolbox container runs.
2. **Practice.** Vendor the base and the shared rules:
   `node <django-cfg>/workflow/base/practice.mjs sync --project . --kind frontend`
   (or `django`). A repository with both apps keeps one base at its root and a rules
   folder per app: `--kind frontend=frontend/@rules/shared,django=django/@rules/shared`.
   In a sparse checkout run `git sparse-checkout add @workflow` first, or `git add`
   refuses the new files. Copy `custom-template/` to `@workflow/custom/` and fill it.
   *Check:* `node @workflow/base/practice.mjs check` passes.
3. **Instructions.** The project's `CLAUDE.md`/`AGENTS.md` sends readers to
   `@workflow/base/README.md`, then `@workflow/custom/README.md`, then
   `@rules/`. *Check:* a fresh agent reaches the Next action from them alone.
4. **Plan.** `@dev/active/<outcome>/PLAN.md` with rows, evidence and Next
   action. *Check:* it names the first row.
5. **Storybook workbench.** Dev image, harness with the MCP endpoint, story
   suite, reference beside the story (`WORKBENCH.md`). *Check:* `/mcp` answers;
   the suite passes once.
6. **Preview.** The dev server is exposed privately by a person at the host
   (`build-host.md`). *Check:* the end-to-end probe passes.
7. **Gates.** Add `practice.mjs check` to the project's gates beside
   type-check, tests and the story suite; they run once per batch on the host.
