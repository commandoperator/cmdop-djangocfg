# Docker CFG development workspace

Use Linux Docker Engine 28 or newer on the workspace host, Compose v2 and
Buildx, Git, Python 3.10+, curl and OpenSSL with Ed25519 support. Run Docker as
an authorized non-root operator. Older engines do not reliably isolate
[loopback port publications](https://docs.docker.com/engine/network/port-publishing/).
Quickstart fetches missing PostgreSQL, Redis and Nginx images by their reviewed tags; existing images are not repulled.
The Docs dev service can use up to 10 GiB of RAM. This is not production.

From the Git root, run `make docker-quickstart`. It defaults to loopback ports
28080 through 28083 for demo, Docs, Storybook and API. If the range is busy,
set `CFG_BASE_PORT`. The Compose project is stable per checkout; override it
with `CFG_PROJECT` when you intentionally want a different name. The CMDOP
machine defaults to that project's name plus `-dev`. Never copy private state
or machine identity between projects.

The command prints the private `private.env` path. Export it as
`CFG_ENV_FILE` for `make docker-preview`, `make docker-up` (restart without
bootstrap), and `make docker-stop`. The stop keeps data.

## Open a remote stack on your laptop

On your laptop, from the Git root, run
`make docker-forward CFG_SSH_HOST=my-dev-server CFG_BASE_PORT=28080`.
Use the same starting port the server prints. This forwards all four
ports to localhost, including API/WebSocket; it never exposes a public
listener or copies credentials. Leave the tunnel running and open
`http://localhost:28080` on the laptop. For a local Docker engine, no SSH
tunnel is needed. CMDOP admission does not create this browser tunnel.

## Upgrade an existing checkout

Stop it with its old launcher first. Update the same checkout in place; do
not move it or create a second identity. Point `CFG_ENV_FILE` at its existing
external private environment and run `make docker-migrate-layout`. This
makes a private backup, changes only the two host paths, and starts nothing.
Run `make docker-bootstrap` to install frontend dependencies at their new host
path, then `make docker-up`. Roll back by stopping the new layout, returning
to the previous Git revision, and restoring the saved private environment
before starting. Do not overwrite an existing backup or delete Docker volumes.

## If Docker runs out of network subnets

A free browser port does not guarantee a free Docker subnet. If Docker says
all predefined address pools have been fully subnetted, ask the Docker
administrator to free capacity. Remove only specifically identified, abandoned
networks whose project ownership and lack of attached containers you have
verified. Do not prune unrelated projects, change the shared daemon's network
configuration, or remove volumes. Then rerun the same quickstart.

## Connect the agent

CMDOP starts with the development services but a new workspace is **not
admitted automatically**. After the owner reviews and accepts the current
agreement using the [CMDOP CLI guidance](https://docs.cmdop.ai/reference/cli),
set `CMDOP_ACCEPT_AGREEMENT` to the exact accepted version in the external
`private.env`. The launcher never selects or accepts an agreement itself.
Then use `make docker-agent-key` in a private operator terminal to get the
public identity, admit that exact machine through your
contour, then run `make docker-agent-connect CFG_CMDOP_SERVER=...` with the
contour's approved WSS endpoint. Use `make docker-agent-status` to distinguish
a started container from an online, admitted machine. Grant client access
separately. Never copy another machine's identity or paste credentials into
chat. The default has no public tunnel or production switch.

The reference app is in `django/` and the frontend in `frontend/`. Python
framework source is at repository root in `django_cfg/`. See [workflow](../workflow/README.md)
for optional agent collaboration and [SSR tooling](scripts/ssr/README.md).
