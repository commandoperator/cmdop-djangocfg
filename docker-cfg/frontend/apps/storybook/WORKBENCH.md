# Product Storybook workbench: adopting the setup

How a product frontend built on Django-CFG runs Storybook as its development
workbench: a hot-reloading dev server in the Docker workspace, an MCP endpoint
for coding agents, story tests with accessibility checks, the design reference
beside every page story, and typed mocks that the live page replaces without
touching components. Use it to start a new product or to bring an older
workspace up to date. Each step ends with a check.

**All work happens on the build host.** The dev server, installs, type-checks,
tests, story suites, builds and screenshots run in the dev container on the
build host, next to the checkout. The developer's laptop runs no dev server and
compiles nothing: it opens a browser on a private preview of the server (section
4) and, for agents, calls the host through its machine tools (section 5). This is
the point of the setup, not an option: one environment, the same for every
person and agent, and a laptop that stays free.

The setup was proven in a product workspace and ships in this repository's
canonical Storybook (`apps/storybook`): `addon-mcp` and the components manifest
in `.storybook/main.ts`, `.storybook/manager.ts`, the dev image in
`docker/Dockerfile`, the supervised dev and static probe scripts, image gate,
and `scripts/pair.mjs` (`pnpm pair`). Adopt the canonical files or their
byte-identical helpers in the practice `storybook/` folder.
The reference mirror, the import-boundary gate and the Design panel stay product
patterns; this page describes them.

## One canonical workbench per project

Follow the normative
[one-project Storybook rule](https://github.com/commandoperator/cmdop-djangocfg-agents/blob/main/workflow/base/storybook/README.md#one-project-one-running-storybook).
Keep one running Storybook, one integrated main-backed story catalog and
one private preview for the product, not one per repository, frontend,
agent or lane. The stage table names its actual owner and launch source.
Merge accepted story, fixture, reference and harness changes before
refreshing it. Check the mounted source, index, static assets and
preview; stop superseded owned Storybook services and retire their
startup/preview definitions without losing unique work or archived
evidence. Do not confuse an integration app using the toolbox with a
second Storybook. No new persistent preview for comparisons or tests.

Ordinary source, reference and design review, including milestones, uses
the same live HMR server. Do not run a static catalog build as a gate.
Follow the [HMR-first contract](https://github.com/commandoperator/cmdop-djangocfg-agents/blob/main/workflow/base/storybook/live-first.md).
The canonical app has no ordinary build script; its explicit build:review
requires STORYBOOK_REVIEW_REF for a documented owner-approved frozen
interactive exception. The build-host candidate CLI also refuses a
Storybook build without that reference before creating a job.


## 1. What you get

- **Dev server with hot reload** in a container on the build host, reviewed in
  a browser through a private preview; edits show without a rebuild.
- **MCP endpoint at `/mcp`** (`@storybook/addon-mcp`): an agent lists
  components and stories, reads story code, gets preview links and runs stories
  (render, play function, axe) in headless Chromium in about ten seconds.
- **Story suite** (`@storybook/addon-vitest`, Vitest browser mode with
  Playwright): every story renders, its play function passes, no serious axe
  violation. Run once per batch, not per edit.
- **The reference beside the story**: each page story carries its design
  references in the Design panel (`@storybook/addon-designs`), and a script
  renders the story at desktop width next to the reference as one image.
- **Typed mocks behind host seams**: components never fetch; stories wire
  fixtures where the live host wires generated hooks.

## 2. The dev container

For automated browser tests, MCP test-run and reference pairs, use the
existing workspace toolbox plus its pinned Playwright Chromium
(`apps/storybook/docker/Dockerfile`; keep `PLAYWRIGHT_VERSION` equal to the
`playwright` pin in `apps/storybook/package.json`). Interactive review is
performed in the reviewer's browser through the private preview; the
Storybook HTTP server does not require a local Chromium process. Do not
start a persistent browser service. Reuse the workbench's installed
browser or an already approved compatible runner, and close bounded
one-shot browsers on success, failure and cancellation. Do not skip the
required automated suite or axe just because a remote review worked.

For an admitted image update:

```bash
docker build --build-arg BASE_IMAGE=<your toolbox image> -t storybook-dev:local apps/storybook/docker
```

`BASE_IMAGE` must be a tag: BuildKit treats a bare image id in `FROM` as a name
on Docker Hub and fails pulling it. Tag a pinned id first
(`docker tag sha256:<id> toolbox:pinned`).

Run Storybook in it as a long-lived service:

- **Same port inside and outside** (`node scripts/storybook-dev.mjs --host 0.0.0.0
  --port P --ci`, published as `127.0.0.1:P:P`). The wrapper adds
  `--exact-port` and `--no-open`. With different ports the
  HMR socket dials the wrong one and updates never arrive while the log still
  prints `hmr update`.
- **Polling watcher on bind mounts**: `CHOKIDAR_USEPOLLING=true`,
  `WATCHPACK_POLLING=1000`, and `--ulimit nofile=65536:65536` (without it the
  watcher dies with EMFILE).
- **Memory**: `NODE_OPTIONS=--max-old-space-size=4096`.
- Run as the checkout's owner (uid of the files), with the pnpm store in a named
  volume; install as that user or packages fail to resolve silently.
- Design references and rules mounted **read-only**.
- Use the supervised command rather than bare `storybook dev`. It watches
  the whole `.storybook/` configuration tree on bind mounts, debounces edits,
  stops only its own child, and restarts on the same port; normal story edits
  still hot-reload. It never kills an unrelated process using that port.
  Restart manually after a new workspace package (Vite caches a failed
  resolve), or when a static source moves without a configuration edit.
- Pin `vite` in the Storybook app to the version the workspace already uses. A
  newer pin rehoists Vite for every package and silently changes other apps'
  test runtime.
- If the app's `tsconfig.json` extends a workspace package's base config, list
  that package in the app's dependencies; without it the framework plugin dies
  at start with TS6053 and the container restart-loops.
- A small script fails when the image's `PLAYWRIGHT_VERSION` and the package's
  `playwright` pin differ.
- One-shot tests should reuse the existing workbench and approved runner,
  not install a second persistent dependency set or start a competing
  Storybook. A standalone Storybook listener needed by a test must be
  serialized with the canonical server; restore and verify the same
  preview afterward. Keep temporary outputs bounded and the whole
  reference tree accessible when `staticDirs` points outside the app.

**Check:** the index alone is not proof that images are served. After the
index is ready, the supervisor runs the static probe against the actual
origin. Run it on demand from the Storybook app with its installed
dependencies (in the dev container, or on the build host with the same tree):

```bash
pnpm check:static-dirs --url http://127.0.0.1:P
# A host-side check of an unsupervised container:
node scripts/check-static-dirs.mjs --url http://127.0.0.1:P --container <container>
```

The probe loads the actual `.storybook/main.ts` using Storybook's config loader
and fetches a real file for **each** configured `staticDirs` mapping, including
object mappings and individually mounted files. It requires HTTP 200 and
matching SHA-256 bytes; an HTML fallback, absent/empty source or stale mapping
fails. This is a representative mapping check, not a crawl of all images.
The optional host-side `--container` check compares the configuration tree's
newest file with Docker StartedAt. An older container is a warning; unless the
actual supervised child start is supplied with `--started-at <ISO time>`, stale
configuration fails the check. A child can restart in the same container:
the supervisor logs its real start time and uses that time for the startup
probe. Do not pass a fresh time in place of the actual start. After a
configuration change, verify the new generation's probe; after moving a
static source without changing the config, restart and probe explicitly.
A failed startup probe exits nonzero instead of presenting a green workbench.
No Docker socket is needed in the dev container.

For a build host without Node, read Docker StartedAt on the host, then run
the probe in the existing dev container with that exact time:

```bash
STARTED_AT=$(docker inspect --format '{{.State.StartedAt}}' <container>)
docker exec <container> node scripts/check-static-dirs.mjs --url http://127.0.0.1:P --started-at "$STARTED_AT"
```

Run from the Storybook app directory (use `docker exec -w <app-dir>` if
needed). For a supervised child, use its logged start time instead.
Existing Docker launchers or Compose commands that call Storybook's binary
directly must switch to the wrapper in their own reviewed runtime update;
a package script change cannot alter an already-running command.

The scripts `scripts/check-static-dirs.mjs` and `scripts/storybook-dev.mjs` are
also vendored under the practice's `storybook/`. Run either pair from the app
root; the probe resolves the app's installed Storybook loader. A project may
invoke the vendored scripts directly, or copy both canonical files together.
Keep the project-specific asset map in its own `main.ts`.

`pnpm test:workbench` exercises failed/mismatched asset responses and stale
configuration. `pnpm test:workbench:restart` runs an isolated real dev server
and proves that moving a static directory and changing main.ts restarts the
child while an ordinary story edit does not. Serialize this listener test
with the canonical workbench; stop the existing server for the bounded test,
then restore its same source, port and private preview. Do not run both
Storybooks concurrently. HMR can also be proven without a
person: open a story, append a temporary story export, wait for the new index
entry, then restore the file.

### The version line

One line of versions for the whole workspace; this app's `package.json` is the
reference. Upgrade them together, and before starting check the newest with
`npm view <package> version`:

| Area | Packages | Rule |
|---|---|---|
| Storybook | `storybook`, every `@storybook/*`, `@storybook/addon-mcp` | one exact version for all (10.6.9 on 2026-12-01); `@storybook/addon-designs` has its own line (12.x) |
| Story tests | `vitest`, `@vitest/browser-playwright` | one version (5.1.2) |
| Browser | `playwright` and the image's `PLAYWRIGHT_VERSION` | equal (1.65.1); a script checks it |
| Build | `vite`, `typescript` | the version the workspace already uses; a newer major is its own planned change, not part of a Storybook upgrade |
| Framework | `@djangocfg/*` | the latest release of each package, all `@djangocfg/*` together |

In a pnpm workspace raise the lower bound of every `^` range too (packages
often declare `storybook` and `vitest` for their own stories), so one version
resolves and the lockfile holds no second copy. Update the lockfile, then run the
story suite once on the build host.

## 3. The harness (`.storybook/main.ts`)

```ts
addons: [
  '@storybook/addon-a11y',
  '@storybook/addon-themes',
  '@storybook/addon-vitest',
  '@storybook/addon-designs',
  '@storybook/addon-links',
  { name: '@storybook/addon-mcp', options: { toolsets: { dev: true, docs: true, test: true } } },
],
features: { componentsManifest: true },   // feeds the MCP docs tools
```

- One version for `storybook`, every `@storybook/*` package and `addon-mcp`;
  upgrade them together.
- `manager.ts`: hide the "open in editor" toolbar button
  (`addons.setConfig({ toolbar: { 'open-in-editor': { hidden: true } } })`);
  it cannot reach an editor from a container.
- `preview.tsx`: one decorator renders the app's providers in the order the app
  layout uses (site config, i18n, the app layout with its single `BaseApp`), so a
  story looks and behaves like the page. Stories never mount providers
  themselves. Add viewport presets (desktop to phone) and toolbar globals for
  locale and theme.
- The preview stylesheet loads the host's CSS chain with every `@import` first,
  then `@plugin`, `@source` (one per package that emits classes), `@layer`.
  PostCSS config is CommonJS (`postcss.config.cjs`).
- `vitest.config.ts`: one project `storybook` with `storybookTest({ configDir })`
  and headless Playwright Chromium; the MCP `test-run` tool uses the same project.

- In the preview's existing `afterEach`, run
  `await checkStoryImages(context)` from `preview/image-gate.ts` (also in
  the practice's `storybook/` folder), after the console gate. It fails the
  actual Vitest story on a broken requested `<img>` (complete, naturalWidth
  zero) or an eager image that never settles. Offscreen lazy images that
  have not attempted a load are not forced to fetch; cover them with a
  scrolling play function. This check does not assert CSS background images.
  Deliberate image-failure scenarios must assert their fallback replaces the
  broken image; do not waive the global check. The canonical contract smoke
  tests exercise a real static SVG and a broken-image fixture.
- Render-loop guard (`preview/render-loop-guard.tsx`, 2026-12-16): the innermost global decorator wraps each story in
  a `React.Profiler`. More than 300 commits a second for three seconds running means a loop (a burst at mount is not: the chat
  capabilities overview commits ~700 times in its first second, then settles): the guard unmounts the story (the page
  stays usable), shows why in its place, and the preview `afterEach` fails that story by name. Before it, an effect
  loop froze the browser and the runner reported only "Failed to run" for the whole file. Per story:
  `parameters: { renderLoop: { limit: N } }` for a story that really commits that often, `renderLoop: false` to turn
  it off (only with a reason). Self-test: `stories/_smoke/RenderLoop.stories.tsx`.
- Console gate, per story: `parameters: { consoleAllowed: [/pattern/] }` only for a story whose subject is the
  message (the render-loop self-test expects React's "Maximum update depth exceeded"). Never a global suppression.
- No images from other sites (`preview/image-gate.ts`, 2026-12-16): a story that renders an `<img>` from another
  origin fails, because one pravatar.cc hiccup turned a Stage 2 run red. Use the placeholders in
  `public/workbench/img/` (avatars with an initial, gradient "photos"); a broken image is a local missing path such as
  `/workbench/img/missing.jpg`. A component that must load remote images (map tiles) opts out per story with
  `parameters: { externalImagesAllowed: true }`.

- Accessibility is blocking where it matters: `parameters.a11y.test = 'error'` on
  baseline stories. On first runs axe found real defects that unit tests and
  review had missed: a link `aria-label` without its visible text (WCAG 2.5.3),
  text dimmed by opacity, an unselected segmented-control item and white text
  on a destructive fill below contrast. Never dim text with opacity; check both
  themes.

**Check:** `vitest run --project storybook` passes; the MCP endpoint answers.

### Themes: light, dark, system

The toolbar's `theme` global has `light`, `dark` and `system`, with `system` the
initial value. One decorator owns the class on `<html>` (portals render outside
the story):

```tsx
const dark = (theme: string) =>
  theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
export const withTheme: Decorator = (Story, { globals }) => {
  const theme = globals.theme ?? 'system';
  useEffect(() => {
    const apply = () => document.documentElement.classList.toggle('dark', dark(theme));
    apply();
    if (theme !== 'system') return;
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
  return <Story />;
};
// preview: globalTypes.theme = { toolbar: { items: ['light', 'dark', 'system'] } }, initialGlobals.theme = 'system'
```

The manager follows the OS: `theme: matchMedia('(prefers-color-scheme: dark)').matches ? themes.dark : themes.light`
(with `create(...)` for the brand). A component never sets `.dark` or a fixed
palette on itself; a block that must stay dark in both themes is a design
decision with its own tokens, recorded. Check: the suite runs each visual story
in both themes (a `dark` story variant or a second run with `theme: 'dark'`).

### JSON imports

`import x from './a.json' with { type: 'json' }` breaks a story ("Unexpected
identifier 'assert'", then "Vitest failed to find the current suite"): Next 16's
SWC, which `@storybook/nextjs-vite` uses, rewrites `with` to `assert`, and the
option is hard-coded. Add the base's `storybook/json-import-attributes.ts` plugin
in `viteFinal` (`config.plugins = [...(config.plugins ?? []), jsonImportAttributes]`);
the canonical `main.ts` does.

## 4. MCP for coding agents

Register the endpoint in the agent client, for example:

```bash
claude mcp add --transport http --scope local my-storybook http://localhost:P/mcp
```

Tools: `docs-list`, `docs-show`, `docs-show-story`, `stories-find-by-component`,
`stories-preview`, `test-run`, `get-storybook-story-instructions`.

Practice:

- It is the first tool for Storybook work; reading story files is the fallback.
- After a UI change: `stories-find-by-component` for the changed files, then
  `test-run` on those stories. A failing play or a serious axe violation is fixed
  before the batch closes.
- While someone reviews live through hot reload, check only the touched story;
  type-check, package tests and the whole story suite run once, at the end of the
  batch.
- `test-run` can report stale results on a bind mount: confirm a surprising
  result with a fresh `vitest run`.
- The endpoint has no sign-in of its own: reach it on the host's loopback or
  through a private preview (below), never through a public exposure.

### Reviewing through a private preview

The dev server listens on the build host's loopback; a person reviews it through
a private preview address, not a forwarded SSH port. With CMDOP on the host:

- A person at the host runs `cmdop expose <port> --name <name>` and confirms it
  (an agent never opens a port by itself). The name is 1 to 20 characters of
  `a-z` and `0-9`: no hyphen, underscore or capital. It prints
  `https://<name>-<workspace address>.cmdop.page`. One preview per dev server
  and port: `cmdop expose --list` before adding one, `--stop <name>` when a superseded service or temporary preview is retired.
  Keep the canonical shared Storybook preview stable across review batches.
- The preview is private: the reviewer presses "Sign in with CMDOP" (their
  workspace session is handed over, nothing is pasted). A share link for a
  guest lasts 1 hour, 1 day or 7 days and opens that preview only. A public
  exposure is a separate, deliberate switch and never carries `/mcp`.
- The app sees itself at `localhost`: host checks, Django CSRF, Next server
  actions and Vite HMR sockets work with no setting; a foreign Origin stays
  foreign. Add the preview host to Storybook's and Vite's `allowedHosts` (one
  exact lower-case hostname, validated) if they check it.
- Limits: a link carries 4 page loads at a time plus 3 WebSockets (HMR and the
  Storybook channel); about 90 s to the response head; request bodies above
  about 4 MiB refused. On overload the browser gets a "busy" page with
  `Retry-After` instead of hanging, so keep one tab per Storybook. 404 not
  exposed, 502 nothing listening, 503 offline, paused or busy. A preview is
  development access, not hosting.
- **Check** before telling anyone it is ready: an end-to-end probe mints a
  short-lived token granted `http`, walks the sign-in as a browser does, reaches
  the app by cookie and by bearer, then revokes the token in a trap so it is
  revoked even when the probe fails. A DNS record or a sign-in page alone is not
  a pass. Tokens are minted by the owner or the probe, never typed by an agent
  into a page or a chat.

## 5. Agents on the build host

An agent works on the build host through the host's machine tools (with CMDOP:
its MCP server), not through SSH:

- `machines_list` first: the exact machine name and `online`; online is not
  permission. Then one low-impact read with an explicit working directory.
- Commands with an exit code: `exec_run` (working directory, timeout; a
  non-zero exit is a result). Dev servers, builds and watchers: `task_start`,
  `task_output`, `task_stop`, so they outlive one call. Files: `fs_read`,
  `fs_list`, `fs_search` for reading, `fs_write`/`fs_edit` for small edits.
  Processes, journal and disk tools for diagnosis.
- Commands run as the user the machine program runs as: run it as the
  checkout's owner so files keep the right owner.
- Each call is checked against the machine's access policy, set by a person at
  that machine. A refusal is the answer: never route around it with another
  credential, machine or shell trick.
- Never launch, prompt or message another AI through the machine; use your own
  client's delegation. No deploys, releases, pushes, service stops or data
  deletion without the owner's word. Never print a secret; fingerprints only.
- Git stays normal: commits in the build host's checkout with explicit paths.

## 6. The reference beside the story

- Keep design references (visual concepts, wireframes, guides) in one canonical
  folder. A sync script copies an allowlist into a generated, git-ignored folder
  served by Storybook (`staticDirs`), with a manifest of hashes; it builds in a
  stage folder and swaps it in atomically.
- A typed map names each page's references; `parameters.design =
  designOf(page)` puts them in the Design panel. A test fails when a page story
  has no `design` parameter.
- A `pair` script screenshots a story at desktop width and writes it next to its
  references as one image (`pnpm pair --story <id> --ref <image> --out pair.png`). A page is done when that image is reviewed and every
  deviation is fixed or recorded as a decision row (`RD-NN`).
- **Compare view**: one full-screen story (`Reference/Compare`, panel hidden)
  shows the approved reference on the left and the current story on the right,
  with a select of screens and a note that the left side wins. One typed map
  feeds it, the Design panel (`designOf`) and `pair`: per screen a key, a title,
  the reference address and the id of the story that ports it; a screen with no
  story says so, so gaps are visible.
  - HTML reference (a built prototype): serve it from the same Storybook
    (`staticDirs: [{ from: '<prototype>/dist', to: '/reference' }]`) and show it
    in an iframe; same origin, so the story can write the theme into the
    reference's storage before it loads, and both switch together. Key the
    iframes by theme and anchor so they reload on change.
  - Image references (concepts, wireframes): the left pane is an image viewer
    with zoom instead of an iframe; no theme hand-off.
  - Order the roots in `storySort` as the practice page `storybook-structure.md` says
    (`Current design`, design roots, `Reference`, `Components`, `Integration`, `Legacy`).
- **Width probe** (done gate): open the story at 390×844 and at 1440×900, wait
  for the root, then in Playwright:

  ```js
  const probe = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    viewport: innerWidth,
    past: [...document.querySelectorAll('body *')].filter((e) => {
      const r = e.getBoundingClientRect();
      if (r.width === 0 || r.right <= innerWidth + 0.5) return false;
      for (let a = e.parentElement; a; a = a.parentElement) {
        if (['auto', 'scroll', 'hidden'].includes(getComputedStyle(a).overflowX)) return false;
      }
      return true;
    }).map((e) => e.tagName.toLowerCase() + (e.id ? `#${e.id}` : '')),
  }));
  // Pass: probe.scrollWidth === probe.viewport && probe.past.length === 0
  ```

  The row records both lines ("scrollWidth 390 at 390, none past").
- Improve the reference, do not copy it: composition, hierarchy and consistency
  follow the shared page-composition rules; departures are recorded.

## 7. Typed mocks behind host seams

- Components never fetch. They take the answer as props in the generated API
  type, or a slot the host fills.
- Stories are the host: they wire global providers (buyer settings, auth) and
  answer from fixtures where the live host calls the generated hooks. Each
  fixture header names the endpoint and the generated hook that replaces it.
  Moving to live data is then the host's change only.
- Fixtures are typed by the generated client and parsed by its schema in a test;
  values are labelled synthetic; lists come from seeded generators.
- The host owns a pure mapping from the API answer to the component's props;
  the live page and the story call the same function, so a story cannot drift
  from what the page renders.
- Links come from the route registry (typed path builders), passed in as props;
  component source never spells a path.
- An import-boundary script keeps the new UI package from deep-importing an old
  one; only named public seams are allowed.

## 8. Plans and journal

In short (maintainers keep the full practice in the shared rules):

- A scheduled run with nobody watching starts from Next action, takes one row,
  ends with evidence or a written blocking question, and never deploys,
  releases, pushes, deletes or messages anyone.

- `@dev/{active,planned,blocked,completed,decisions}/<outcome>/PLAN.md`: a
  status header, rows with evidence, and a final **Next action** that overrides
  any order given in a prompt.
- A UI journal: one checkpoint per batch (what, why, where it stumbled) and a
  workarounds register (`UIW-nn`, with a `WORKAROUND(UIW-nn)` tag in the code so
  `git grep` finds every open one).
- Insights are written as they are found, in the same commit as the code that
  needed them: a lesson that lives only in a chat is lost.

## 9. Moving an older workspace over

1. Compare your toolbox and compose files with the current `docker-cfg`
   (`toolbox/Dockerfile`, `compose.yaml`); update the base first.
2. Upgrade Storybook, all `@storybook/*`, Vitest and Playwright together; pin
   Playwright in the image to the package pin.
3. Add the dev container on the build host (section 2), then the harness (3),
   MCP and the private preview (4), and agent access through machine tools (5).
4. Move fetching out of components into host seams with typed fixtures (7),
   one page family at a time.
5. Add the reference mirror, the Compare view and `pair` (6), then the plan and
   journal (8).
6. Run the checks of each section; record what you skipped and why.

## 10. Bringing improvements back

Work proven in a product returns here, or the next product starts from an old
copy:

- **Classify** each change: general (true in another product with other data)
  or product-specific. Only general work moves.
- **Move** it to its owner: a component or hook to its package, a rule to the
  shared rules, the workbench pattern to this page or `apps/storybook`.
- **Leave a pointer** in the product (what moved, where) instead of a second
  copy.
- **Verify** that the release projection carries it (`make release-dry` in the
  release tooling) and that no host name, personal path or private detail is in
  the public text.
- The product's plan row closes only when the upstream change is merged or
  recorded as a follow-up.
