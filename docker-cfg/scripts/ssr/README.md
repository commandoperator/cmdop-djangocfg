# Verified frontend build and image workflow

These are optional build-only tools for the canonical customer workspace
at `docker-cfg/frontend`. They use committed Git inputs, not an
active development server, and do not depend on the framework publisher
or a particular machine, domain, or registry account.

Use an authorized Linux Docker operator, a local Docker Engine with
Buildx, Git and Python 3.10+, a non-system data mount with sufficient
free space, and a new directory below an owner-private (0700) parent
outside the customer Git root. Allow at least 30 GiB free on both the
build and Docker storage mounts and the resources required by the
selected application. Provide an already reviewed local builder image
with Node 22, npm, Git and a compatible Linux runtime, and an exact
reviewed local Node 22 runner image. These commands do not provision
or pull base images.

From the actual customer Git root, first commit the intended frontend
source and lockfile. Then run:

```sh
python3 -m solution.docker.scripts.ssr.frontend_customer candidate \
  --app docs --root "$PWD" --expected-head "$(git rev-parse HEAD)" \
  --work-dir "$PRIVATE_BUILD_DIR/docs-candidate" --storage-mount "$DATA_MOUNT" \
  --builder-image "$BUILDER_ID" --runner-image "$RUNNER_ID"
```

Set the variables to reviewed absolute paths and immutable image IDs.
For Demo, also pass `--api-origin` and `--site-origin` with the customer's
explicit HTTPS (or loopback HTTP) origins. Ordinary Storybook review
uses the existing live HMR workbench, not a static build. A static
candidate is a rare owner-approved frozen interactive review, not an
SSR runtime image: select --app storybook and supply
--storybook-review REVIEW_REFERENCE (the actual approval record).
The reference is recorded in the receipt, not an authentication token.
Missing or irrelevant references refuse before job creation.
Dependency preparation uses the
frozen pnpm lock and official package registry. The application build and
HTTP smoke are offline. The provided app profiles and smoke checks describe
this reference solution; customize and review them when changing the app
contract. No generic arbitrary application deployment is implied.

After inspecting the candidate and pinning its reported receipt SHA256:

```sh
python3 -m solution.docker.scripts.ssr.frontend_customer image \
  --app docs --candidate-dir "$PRIVATE_BUILD_DIR/docs-candidate" \
  --receipt-sha256 "$REVIEWED_RECEIPT_SHA256" \
  --work-dir "$PRIVATE_BUILD_DIR/docs-image" --storage-mount "$DATA_MOUNT" \
  --base "$REVIEWED_NODE_DIGEST"
```

The base must be the reviewed `node@sha256:...` repository digest resolving
locally to the candidate's runner image ID. The image command checks the
complete filesystem inventory and runs a read-only, networkless HTTP
smoke. It may retain earlier compatible Next static assets via repeatable
`--retain CANDIDATE_DIR RECEIPT_SHA256` pairs. Same-URL different-byte
collisions are refused. Use the verified image ID rather than the
mutable discovery tag; receipt hashes are local identities, not signatures.

Keep build state and logs outside Git. Do not transfer private configuration,
credentials or production data into these jobs. The heuristic source
scanner cannot prove that arbitrary source is safe; review all build inputs
and dependency scripts. These commands neither publish images nor open
ports or switch public traffic. Production ingress, certificate trust,
backend readiness, data migrations and rollback are separate owner-reviewed
deployment work.
