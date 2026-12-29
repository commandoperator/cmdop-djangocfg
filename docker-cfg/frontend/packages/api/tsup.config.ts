import { defineConfig, type Options } from 'tsup';

import { moduleTree } from './scripts/module-tree';

// `pnpm build` empties dist/ before tsup and runs scripts/check-dist.mjs after
// it. Do not use `clean: true` here instead: tsup builds these configs at the
// same time into one outDir, so each config's clean would delete files another
// config has just written.

const ENTRIES = {
  // Server-safe: fetchers, schemas, types and the generated hooks.
  index: 'src/index.ts',
  // MSW handlers and Faker response factories.
  mocks: 'src/_api/mocks.ts',
  // Contexts, hooks, utils.
  auth: 'src/auth/index.ts',
  // The key registry (no client, no dependencies).
  storage: 'src/storage.ts',
  // Middlewares.
  'auth-server': 'src/auth/server.ts',
  // Operations and hooks.
  clients: 'src/clients.ts',
  // Convenience hooks around the generated ones.
  hooks: 'src/hooks/index.ts',
};

// "use client" stands on these entries alone. The files they share with the
// root entry stay without it, or the root would hand a server component client
// references instead of functions. scripts/check-dist.mjs holds both rules.
const CLIENT_ENTRIES = ['auth', 'clients', 'hooks'];

// Once each entry was bundled alone and carried its own copy of the generated
// client and the runtime: a page that used two entries loaded them twice. One
// auth store per page still comes from the runtime itself (a `globalThis`
// slot), because an ESM and a CJS copy can meet in one page.
export default defineConfig(async () => {
  const tree = await moduleTree(ENTRIES, CLIENT_ENTRIES);

  const modules = (format: 'esm' | 'cjs', extension: string): Options => ({
    entry: tree.entry,
    format: [format],
    outDir: 'dist',
    target: 'node18',
    platform: 'neutral',
    sourcemap: true,
    splitting: false,
    esbuildPlugins: [tree.plugin(extension)],
    esbuildOptions(options) {
      // Don't inline process.env.NODE_ENV — let consumer (Next.js) handle it
      options.define = { ...options.define, 'process.env.NODE_ENV': 'process.env.NODE_ENV' };
      options.preserveSymlinks = true;
      // No `keepNames`: it adds a call per function at the top of a module, and a bundler keeps every one of them.
    },
    outExtension: () => ({ js: extension }),
    ...(format === 'esm' ? { onSuccess: tree.verify } : {}),
  });

  const types = Object.entries(ENTRIES).map(([name, file]): Options => ({
    entry: { [name]: file },
    format: ['esm', 'cjs'],
    outDir: 'dist',
    dts: { only: true },
    external: ['react', 'react-dom', 'next', '@tanstack/react-query', 'zod', 'consola', 'msw', '@faker-js/faker'],
  }));

  return [modules('esm', '.mjs'), modules('cjs', '.cjs'), ...types];
});
