import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

const dirname = path.dirname(fileURLToPath(import.meta.url));

function storybookProject({
  name,
  include,
  configDir,
}: {
  name: string;
  include: string[];
  configDir: string;
}) {
  return {
    extends: true as const,
    optimizeDeps: {
      include: [
        '@storybook/addon-themes',
        'storybook/test',
        'storybook/theming',
        // CJS package consumed with named imports by accessibility test setup.
        'aria-query',
        // Draws a page as the server does, before React is started (EarlyPress).
        'react-dom/server',
        // CJS default export consumed by Testing Library's role suggestions.
        'lz-string',
      ],
    },
    plugins: [
      storybookTest({
        configDir: path.join(dirname, configDir),
        storybookScript: 'pnpm dev',
        tags: {
          include,
          exclude: ['manual', 'experimental'],
        },
      }),
    ],
    test: {
      name,
      // Pinned, not left to the default (15 s in browser mode, Vitest 5): a story whose play waits on something that
      // never comes fails by name at 15 s. It cannot stop a synchronous infinite loop: the timer runs in the frozen
      // page, so that case is bounded by the Stage 2 run timeout instead (devops/stage2, STORIES_TIMEOUT_S).
      // Measured 2026-12-16: a never-settling promise failed at 15.07 s; a 10-minute busy loop ran its 10 minutes.
      testTimeout: 15_000,
      browser: {
        enabled: true,
        // Media stories start playback from a synthesized click, which is not a real user gesture; without this flag
        // Chromium refuses every play() with NotAllowedError (widgets/player element stories).
        provider: playwright(process.env.STORIES_BROWSER === 'webkit' ? {} : { launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } }),
        headless: true,
        // STORIES_BROWSER=webkit: the engine of Safari, by hand (`pnpm exec playwright install webkit` once).
        instances: [{ browser: process.env.STORIES_BROWSER === 'webkit' ? ('webkit' as const) : ('chromium' as const) }],
      },
    },
  };
}

/*
 * There is no `onConsoleLog` here on purpose.
 *
 * One lived in this file, throwing on any browser stderr, and it never ran: in
 * browser mode the preview iframe's console is forwarded by Vite (the terminal
 * lines read `[vite] (client) [console.error] …`) and never reaches that hook,
 * which sees only Node-side process streams. Probed directly — a deliberate
 * `console.error` inside a play function printed and the run exited 0.
 *
 * The gate that does work runs in the browser, as a preview `afterEach`:
 * `.storybook/preview/console-gate.ts`. It also attributes the failure to the
 * story that caused it, which the Node-side hook could not do.
 */
export default defineConfig({
  test: {
    // Vitest deletes this cache (node_modules/.vitest-cache) when pnpm-lock.yaml changes. Stage 2 mounts node_modules
    // read-only, so there the deletion failed and no story ran (2026-12-21); a throwaway container gains nothing from it.
    fsModuleCache: !process.env.CI,
    projects: [
      storybookProject({
        name: 'storybook-contract',
        include: ['contract'],
        configDir: '.storybook-contract',
      }),
      storybookProject({
        name: 'storybook-all',
        include: ['test'],
        configDir: '.storybook',
      }),
    ],
  },
});
