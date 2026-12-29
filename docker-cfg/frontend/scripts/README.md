# Scripts

Utility scripts for the frontend monorepo. Run from `frontend/`.

## Consumer build (`build-fixture.mjs`)

`make build-fixture`: packs every published package with the publisher, installs the tarballs into a copy of
`apps/build-fixture` (a Next app on `createBaseNextConfig`) and runs `next build`. It catches what tsc and Storybook
cannot, such as a source package missing from `DEFAULT_TRANSPILE_PACKAGES`. The npm release requires it green on
Stage 2 (`devops/stage2/README.md`, "Consumer build").

## What a public page takes (`page-weight.mjs`)

`node scripts/page-weight.mjs` bundles `BaseApp` with a legal page and prints the gzipped weight by package and by file,
in about two seconds (`packages/api` and `packages/i18n` must be built). `--why <word>` shows who imports a file,
`--check` fails above the budgets in the script; a test of `packages/layouts` runs it. React and Next are not counted.

## Publisher (`publish/`)

One publisher for synchronized core packages and independent widgets.
The maintainer's release entrypoint is the canonical Django-CFG repository
root on the designated maintainer build host: `make npm-release BUMP=patch` under the existing mirror lock.
See the maintainer release runbook in `devops/DEVELOPMENT-AND-RELEASE.md`.

From the frontend workspace, preparation and local testing are separate
from registry uploads:

```bash
make list
make plan BUMP=patch GROUP=packages
make bump BUMP=patch ONLY=widget-ogimage
make publish-dry
make pack ONLY=api
```

- `packages/*`: a synchronized version for every public core member.
- `widgets/*`: independent versions; unchanged content does not need a bump.
- `plan` reads, `bump` prepares source manifests, and `pack` produces local
  artifacts. `publish-dry` rehearses missing committed versions using
  `npm pack --dry-run`, never uploading.

### Immutable CI release

The canonical maintainer prepares and commits versions, mirrors the source,
and submits one immutable `npm-v<version>` tag. The public mirror's
`npm-publish.yml` invokes `node scripts/publish/cli.mjs publish`. The command
requires the complete committed workspace, a clean tagged source tree, and
the canonical GitHub Actions tag workflow with OIDC. It does not bump
versions, select arbitrary members, accept a local login/OTP, or skip builds.

The publisher checks exact registry versions concurrently (eight reads).
Only HTTP 404 means absent; unknown or malformed answers block the release.
It stages missing members, excluding internal dot/@ directories and stale
build trees before copying, rewrites workspace dependencies to the committed
public versions, builds once through Turbo, and uploads at most four packages
concurrently with mandatory provenance. It logs measured plan, stage, build,
upload and registry visibility durations.

After acceptance, verify every exact tagged version and registry integrity.
An unresolved bounded visibility timeout is pending, not permission to
republish. Resume verification with the canonical release finalizer; never
move the immutable tag. If a genuine CI failure leaves missing versions,
reconcile the exact registry state before rerunning the same workflow.
The owner alone configures Trusted Publishing for a new package, using
`make npm-trust` and `make npm-trust-lock`. Rollback uses deprecation and
dist-tags, not unpublish.

### Layout

| File | Responsibility |
|---|---|
| `cli.mjs` | Local preparation, packaging, immutable CI publishing |
| `lib/missing.mjs` | Exact missing-version plan and publish admission |
| `lib/registry.mjs` | Registry identity, integrity, bounded visibility |
| `lib/workspace.mjs` | Package discovery and source preparation |
| `lib/stage.mjs` | Filtered staging, dependency rewriting, build, upload |
| `lib/content.mjs` | Independent widget content comparison |
| `npm-trust.mjs` | One-time owner setup and publishing lock |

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
