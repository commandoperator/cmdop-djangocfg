import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import type { StorybookConfig } from '@storybook/nextjs-vite';

import { docgenPolicy } from './config/docgen-policy.ts';
import { jsonImportAttributes } from './config/json-import-attributes.ts';

/**
 * Storybook 10.5 + Vite + Next.js framework.
 *
 * Conscious omissions vs. typical 8.x boilerplate:
 *   - no `addon-essentials` — folded into core in 9.x
 *   - no `addon-interactions` — replaced by addon-vitest
 *   - `addon-vitest` runs a tagged Vitest 4 browser project on Playwright
 *
 * See @plans/plan1-storybook/reports/03-storybook-upstream.md.
 */
const config: StorybookConfig = {
  framework: {
    name: getAbsolutePath("@storybook/nextjs-vite"),
    options: {},
  },
  stories: [
    '../stories/**/*.mdx',
    // Discovery and presentation are separate concerns. Test-only and manual
    // stories stay discoverable and use tags to control sidebar/test inclusion.
    '../stories/**/*.stories.@(ts|tsx)',
    // Widget stories live beside the component they cover, so a story is part
    // of the widget's own contract and moves with it.
    '../../../widgets/*/src/**/*.mdx',
    '../../../widgets/*/src/**/*.stories.@(ts|tsx)',
    // Same rule for packages. The single `*` is load-bearing: packages/@sources
    // contains nested references, not live src/ at this depth. Historical
    // packages are outside the frontend workspace in the root @archive.
    '../../../packages/*/src/**/*.mdx',
    '../../../packages/*/src/**/*.stories.@(ts|tsx)',
  ],
  tags: {
    manual: { defaultFilterSelection: 'exclude' },
    experimental: { defaultFilterSelection: 'exclude' },
  },
  addons: [
    getAbsolutePath("@storybook/addon-docs"),
    getAbsolutePath("@storybook/addon-a11y"),
    getAbsolutePath("@storybook/addon-themes"),
    getAbsolutePath("@storybook/addon-vitest"),
    // `/mcp` for coding agents: component docs, story previews, story tests.
    // No auth of its own: reach it locally or through a private tunnel only.
    {
      name: getAbsolutePath("@storybook/addon-mcp"),
      options: { toolsets: { dev: true, docs: true, test: true } },
    },
  ],
  // Feeds the MCP docs tools.
  features: { componentsManifest: true },
  docs: {
    defaultName: 'Docs',
  },
  typescript: docgenPolicy,
  staticDirs: ['../public'],
  // The Vite WebSocket shares Storybook's HTTP server. Its browser-facing
  // address must follow the page origin, not the container's listen port.
  async viteFinal(config, { configType }) {
    const hmr = config.server?.hmr;
    if (hmr && typeof hmr === 'object' && hmr.server) {
      delete hmr.port;
    }
    // Vite 8's optimizer may split a barrel import of lucide-react into
    // thousands of tiny shared chunks. Over a remote dev connection that
    // turns one story into a long HTTP/1.1 request queue. Group only the
    // installed icon library, retaining normal workspace source HMR.
    // This is dependency optimization in dev, not a Storybook release.
    if (configType === 'DEVELOPMENT') {
      const optimizer = config.optimizeDeps ??= {};
      const rolldown = optimizer.rolldownOptions ??= {};
      const output = rolldown.output ??= {};
      const splitting = output.codeSplitting;
      if (splitting !== false) {
        // Manual dependency chunking must preserve ESM initialization order.
        // In particular, React interop and icon exports cannot run ahead of
        // their dependencies when shared chunks form a cycle.
        output.strictExecutionOrder = true;
        const existing = typeof splitting === 'object' ? splitting : {};
        output.codeSplitting = {
          ...existing,
          groups: [
            ...(existing.groups ?? []),
            {
              name: 'lucide-icons',
              test: /node_modules[\\/]lucide-react[\\/]dist[\\/]esm[\\/]icons[\\/]/,
              priority: 100,
              maxSize: 256 * 1024,
            },
          ],
        };
      }
    }
    // Next's SWC writes `assert { type: "json" }`, which Chromium rejects (config/json-import-attributes.ts).
    config.plugins = [...(config.plugins ?? []), jsonImportAttributes];
    return config;
  },
};

export default config;

function getAbsolutePath(value: string): any {
  return dirname(fileURLToPath(import.meta.resolve(`${value}/package.json`)));
}
