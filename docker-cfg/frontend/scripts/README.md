# Scripts

Utility scripts for the frontend monorepo. Run from `frontend/`.

## Publisher (`publish/`)

`node scripts/publish/cli.mjs <list|plan|bump|publish|clean>`, behind the root
`Makefile`. Groups and their versioning policy are in `publish.config.mjs`.

```bash
make list                 # local vs npm
make plan BUMP=auto       # what publish would do — writes nothing
make publish BUMP=patch   # bump, stage, build, publish
```

### Two versioning policies

- **`packages/*` — synced.** One version for the whole set; every member moves
  together so a consumer pins one number for the framework.
- **`widgets/*` — independent.** Each has its own version and is **published
  only when its content changed**. The publisher packs the local package and
  the published tarball and compares them file by file, ignoring `version` and
  `@djangocfg/*` ranges (the publisher rewrites both itself). `--all` forces a
  republish.

### How a release runs

1. Decide every target version (`plan` shows this and writes nothing). An
   unchanged widget keeps its published version, so `bump` writes exactly what
   `publish` would publish.
2. Skip unchanged widgets.
3. Copy each member to `.tmp/publish/` — never publish from the working tree,
   which keeps `workspace:*` throughout.
4. Rewrite `workspace:*` to `^<version>` — **the version that will be on the
   registry**: the one this run publishes, or for a skipped widget the one
   already there. Naming the bumped local version of a skipped package is what
   made it uninstallable for everything depending on it.
5. Build in the original directory (monorepo deps resolve there), copy `dist/`.
6. `npm publish` from the stage.

After all uploads are accepted, verify exact versions with uncached reads for
up to 15 minutes (plus the last bounded probe), polling only unresolved entries.
The 2.1.678 release showed that six minutes can be too short: all uploads were
accepted, but `nextjs` became visible after the job's check timed out. Real
publish rejections still fail before polling. An unresolved timeout is
`REGISTRY_VISIBILITY_PENDING`, not permission to re-publish: keep the stage,
check exact versions read-only, and adopt only when the entire required set is
visible. Do not mark missing or unknown registry results as a consumer pass.

Run it as `make update [patch|minor|major]` from the django-cfg repo root or from `projects/solution/frontend` (default patch); it is `publish --bump <kind>`. Anywhere else there is no `update` target.

`publish` does not ask "publish? y/N": it prints a 3 second countdown (Ctrl+C cancels), or none with `--yes`. A failed gate or build stops it before anything is published.

### The one-time password

Direct publishing with a token that bypasses 2FA is being retired by npm (account
changes since 31 Jul 2026, publishing targeted for Jan 2027; and in practice a
saved bypass token still got `EOTP` on 6 Nov 2026). So the publisher uses your
login plus an OTP and makes that cheap:

- The code is asked for **right after the build**, with a system sound
  (`afplay` Glass) and a macOS notification, so you can walk away during the
  build and are called back when it is time. Elsewhere it rings the terminal bell.
- One code covers the whole parallel run. Type it at once: it lasts ~30 s.
- If npm rejects it (expired, mistyped), you are called again and **only the
  failed packages** are retried, with no rebuild.
- `--otp <code>` skips the prompt. Empty answer = no code.
- `npm whoami` must work (`npm login`, or a token in `~/.npmrc`): the OTP is
  paired with that login. Revoking old tokens needs an OTP too
  (`npm token revoke <id> --otp=<code>`).
- Releases move to Trusted Publishing from CI (below), which needs neither.

### Trusted Publishing (release by tag)

The public repository's `.github/workflows/npm-publish.yml` publishes with npm
Trusted Publishing (OIDC): no token, no OTP, provenance attached by npm.

1. Versions are bumped and committed first (`make bump BUMP=patch`).
2. A tag `npm-v<version>` on the public repository starts the workflow. It runs
   `cli.mjs publish --only-missing --oidc --yes`: exactly the committed versions
   npm lacks, nothing bumped. Do not re-run an accepted batch while visibility
   is unresolved; after all exact versions are verified, a re-run is a no-op.
   `workflow_dispatch` with `dry_run` rehearses it (the `npm` environment allows
   only `npm-v*` tags, so dispatch it on such a tag).
3. Under OIDC (`--oidc`, or `ACTIONS_ID_TOKEN_REQUEST_URL` set) the publisher
   skips `npm whoami`, never asks for a code and passes `--provenance`.

Once, by a package owner with 2FA and npm >= 11.15 (`npm install -g npm@11`):

```bash
make npm-trust DRY=1        # print the commands
make npm-trust              # npm trust github <pkg> ... for every package, 2 s apart
make npm-trust FROM=<pkg>   # continue after a stop
```

Run it right before the first tag: a trust nobody uses expires. A package
that was never published needs one manual publish before it can be trusted.
After a release from the workflow has succeeded:

```bash
make npm-trust-lock         # npm access set mfa=publish <pkg>: require 2FA, disallow tokens
```

then check one package on npmjs.com (Settings → Publishing access) and revoke
the old publish tokens.

Rollback: never `npm unpublish`. `npm deprecate <pkg>@<bad> "<why>"`, point
`latest` back with `npm dist-tag add <pkg>@<good> latest`, then publish a fixed
patch.

### Three failures this design exists to prevent

- **An OTP is single-use.** One code sent with every package in a parallel run
  authenticates the first and fails the rest with `EOTP`. Avoid codes: use a
  token that bypasses 2FA (see Credentials). `npm profile` reports 2FA mode
  `auth-only` while npm still answers `EOTP` on publish, so the mode is no guide.
- **npm's exit code is not the verdict.** It prints `+ name@version` and exits
  0 for a publish it rejected with `EOTP`, so `publishOne` checks the output
  too. Trusting the code is how a release reported eleven successes and landed
  eight.
- **`files` is a recursive whitelist.** `.npmignore` is ignored inside a
  whitelisted directory, so `.claude/`, `@dev/` and `@sources/` shipped to npm
  until v2.1.294. The stage deletes every `.*` and `@*` path before packing.

### Layout

| File | Holds |
|---|---|
| `cli.mjs` | commands, the plan, arg parsing |
| `lib/missing.mjs` | `--only-missing`: which committed versions npm lacks |
| `npm-trust.mjs` | one-time `npm trust` / `npm access set mfa=publish` for every package |
| `fix-repository.mjs` | `repository.directory` → `docker-cfg/frontend/...` |
| `lib/workspace.mjs` | discovers members from `publish.config.mjs` |
| `lib/stage.mjs` | staging, dependency rewriting, build, `npm publish` |
| `lib/content.mjs` | has this package changed since its last release |
| `lib/registry.mjs` | reads npm — versions, whoami, bounded post-acceptance visibility |
| `lib/semver.mjs`, `lib/ui.mjs` | version maths; logging, tables, process running |

## NPM cleanup (`npm-cleanup.js`)

Interactive removal or deprecation of old versions on npm. Discovers the
package list the same way the publisher does. `make cleanup-npm`.

## Use Client Manager

Universal script to manage `'use client'` directives in Next.js App Router projects.

### Usage

```bash
# Scan for files that need 'use client'
node use-client-manager.js scan

# Scan specific directory
node scripts/use-client-manager.js scan packages/ui-core/src/components

# Add 'use client' to all files that need it
node use-client-manager.js add

# Remove 'use client' from all files
node use-client-manager.js remove
```

### What it detects

The script automatically detects files that need `'use client'` based on:

**Third-party libraries:**
- `@radix-ui/*` (UI primitives)
- `vaul` (drawer)
- `recharts` (charts)
- `react-hook-form` (forms)
- `cmdk` (command menu)
- `embla-carousel-react` (carousel)
- `react-day-picker` (calendar)
- `react-resizable-panels` (resizable panels)
- `sonner` (toast notifications)
- `input-otp` (OTP input)
- `framer-motion` (animations)
- `@vidstack` (video player)

**React patterns:**
- React hooks: `useState`, `useEffect`, `useContext`, etc.
- Browser APIs: `window`, `document`, `navigator`, `localStorage`, etc.
- Event handlers: `onClick`, `onChange`, `onSubmit`, etc.

### Examples

```bash
# Check what needs fixing (defaults to packages/)
node scripts/use-client-manager.js scan

# Fix all UI components
node scripts/use-client-manager.js add packages/ui-core/src

# Fix only hooks
node scripts/use-client-manager.js add packages/ui-core/src/hooks

# Remove all directives (for testing)
node scripts/use-client-manager.js remove packages/ui-core/src
```

## Why 'use client'?

Next.js 15 App Router uses a server-first architecture where all components are Server Components by default. Components that use:

- React hooks
- Browser APIs
- Interactive libraries
- Event handlers

Must be explicitly marked as Client Components with the `'use client'` directive.

## Best Practices

1. **Don't add everywhere** - Only add to components that actually need it
2. **Use the scanner** - Let the script detect what needs the directive
3. **Review changes** - Check the scan results before running `add`
4. **Keep Server Components** - Simple presentational components should stay as Server Components for better performance
