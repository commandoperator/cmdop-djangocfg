import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';

import { DEFAULT_TRANSPILE_PACKAGES } from './constants';

// A package that publishes TypeScript source builds under `tsc` and fails in Next ("Unknown module type" on its
// src/index.ts) unless Next transpiles it. widget-video went missing when widget-visual 0.2.2 started to depend on it,
// and every app on createBaseNextConfig that took the update could not build. Checked for every published package in
// `packages/` and `widgets/` whose entry points are .ts/.tsx, not only for the widgets.
const frontendRoot = resolve(process.cwd(), '../..');

interface Manifest {
  name?: string;
  private?: boolean;
  main?: unknown;
  module?: unknown;
  exports?: unknown;
}

/** Entry points other than type declarations: `main`, `module` and every string in `exports` except `types`. */
function entryPoints(pkg: Manifest): string[] {
  const found: string[] = [];
  const walk = (value: unknown, key?: string): void => {
    if (typeof value === 'string') {
      if (key !== 'types') found.push(value);
    } else if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) walk(v, k);
    }
  };
  walk(pkg.main);
  walk(pkg.module);
  walk(pkg.exports);
  return found;
}

function sourcePackages(): string[] {
  const names: string[] = [];
  for (const group of ['packages', 'widgets']) {
    const root = resolve(frontendRoot, group);
    for (const dir of readdirSync(root)) {
      const manifest = resolve(root, dir, 'package.json');
      if (!existsSync(manifest)) continue;
      const pkg = JSON.parse(readFileSync(manifest, 'utf8')) as Manifest;
      if (!pkg.name || pkg.private) continue;
      if (entryPoints(pkg).some((entry) => /\.tsx?$/.test(entry) && !entry.endsWith('.d.ts'))) names.push(pkg.name);
    }
  }
  return names;
}

test('every published package that ships TypeScript source is in the default Next.js transpile list', () => {
  const found = sourcePackages();
  // The scan must see the packages it guards; an empty result would pass for the wrong reason.
  assert.ok(found.includes('@djangocfg/ui-core') && found.includes('@djangocfg/widget-video'), found.join(', '));
  const listed = new Set<string>(DEFAULT_TRANSPILE_PACKAGES);
  const missing = found.filter((name) => !listed.has(name));
  assert.deepEqual(missing, [], `add to DEFAULT_TRANSPILE_PACKAGES: ${missing.join(', ')}`);
});

test('every published widget is in the default Next.js transpile list', () => {
  const listed = new Set<string>(DEFAULT_TRANSPILE_PACKAGES);
  const root = resolve(frontendRoot, 'widgets');
  const missing: string[] = [];
  for (const dir of readdirSync(root)) {
    const manifest = resolve(root, dir, 'package.json');
    if (!existsSync(manifest)) continue;
    const pkg = JSON.parse(readFileSync(manifest, 'utf8')) as Manifest;
    if (!pkg.name || pkg.private) continue;
    if (!listed.has(pkg.name)) missing.push(pkg.name);
  }
  assert.deepEqual(missing, [], `add to DEFAULT_TRANSPILE_PACKAGES: ${missing.join(', ')}`);
});
