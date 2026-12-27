# Build fixture

A minimal consumer app for the npm release gate: `next build` on the packed `@djangocfg/*` tarballs, the way an
app outside this monorepo installs them. It is not a workspace member (`pnpm-workspace.yaml` excludes it).

- `next.config.mjs`: `createBaseNextConfig` with nothing added.
- `app/gallery.tsx`: the main entry of every published package; `app/page.tsx` adds the server-side ones.
- `app/auth/page.tsx`: `AuthLayout` inside `BaseApp` (`app/providers.tsx`).
- `app/visitor/`: an ordinary public page, a text and an assistant that nobody has opened. Its first scripts are weighed: over the limit, or with a
  part that must come on demand among them, the run is red at `first load` and names the file.
- `app/globals.css`: every published `./styles` entry.
- `app/opengraph-image.tsx`: a JPEG card; its bytes prove that widget-ogimage's native `sharp` loads in a built app.

A new published package or `./styles` entry has to be imported here: until it is, the run is red at `coverage`.

Run: `make build-fixture` in `frontend/` (or `make frontend-build-fixture` at the repository root).
`scripts/build-fixture.mjs` explains each step. Stage 2 runs it per commit, and `npm-release` refuses without a green
result: `devops/stage2/README.md`, "Consumer build".
