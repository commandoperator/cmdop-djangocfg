# Build host and private previews

**All development work runs on the build host**, in the project's dev
container beside its checkout: dev servers, installs, type-checks, tests, story
suites, builds and screenshots. A developer's laptop runs no dev server and
compiles nothing. One environment, the same for every person and agent; a
laptop that stays free.

## Reviewing: a private preview, not a port

- The dev server listens on the host's loopback; a person opens it through a
  private preview address (with CMDOP: `cmdop expose <port> --name <name>`,
  printed as `https://<name>-<workspace address>.cmdop.page`).
- A person at the host opens the exposure and confirms it; an agent never
  opens a port by itself. The machine's access policy lists which ports may be
  exposed; widening it is the owner's decision.
- Previews are private by default, signed in through the owner's workspace
  session; a guest gets a time-limited share link to one preview. A public
  exposure is a deliberate, separate switch and never carries an MCP endpoint.
- One preview per dev server and port; list before adding, close when review
  ends. A preview is development access, not hosting.
- **Expose it on the build host's own machine**, never from a laptop through a
  tunnel back to the host. A dev page loads hundreds of modules; through a
  laptop's single link they queue, time out, and one failed module leaves the
  story blank.
- Every project reviews its dev servers and Storybook this way; no SSH tunnel
  from a laptop. A link carries a few page loads and WebSockets at a time and
  answers a "busy" page with `Retry-After` on overload: one tab per Storybook.
- Before telling anyone a preview is ready, run an end-to-end probe (sign-in,
  app by cookie and by bearer, token revoked in a trap).

Exact recipe, limits and the Storybook specifics: the framework's
`docker-cfg/frontend/apps/storybook/WORKBENCH.md`, sections 2 and 4.

## Agents on the host

Agents reach the host through CMDOP first: the machine tools of its MCP server
(`machines_list`, `exec_run`, `task_*`, `fs_*`), with long jobs as tasks, and
private previews for review. **SSH is the fallback**: a sound route when the
machine tools are unavailable or the owner chose it for that host, named in the
project's custom layer; it does not replace CMDOP for previews. A review
preview is a private exposure, never an SSH forward; an SSH forward is
acceptable only for a deployed app's owner-facing view. Each call is checked against the machine's access policy: a refusal
is the answer, never routed around. No AI is launched or messaged through a
machine. Details: `WORKBENCH.md`, section 5.

## Node on a host without node

The host may have no node of its own. Run the practice and other scripts in the
project's dev image, with the checkout mounted at the same path:

```bash
docker run --rm -u "$(stat -c %u .)" -v "$PWD:$PWD" -w "$PWD" --entrypoint node <dev image> @workflow/base/practice.mjs check --project .
```

A gate that finds neither node nor the image prints `SKIPPED ... not a pass`
and exits 0, because nothing else runs it; `PRACTICE_STRICT=1` makes it fail
(`custom-template/Makefile.practice`).

## What stays with the owner

Exposing a port, widening the access policy, tokens, deploys, releases and
pushes.
