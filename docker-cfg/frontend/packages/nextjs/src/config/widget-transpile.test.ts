import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';

import { DEFAULT_TRANSPILE_PACKAGES } from './constants';

// Widgets publish TypeScript source; a widget missing from the default list builds under `tsc` and fails in Next
// ("Unknown module type" on its src/index.ts). widget-video went missing when widget-visual 0.2.2 started to depend on
// it, and every app on createBaseNextConfig that took the update could not build.
const widgetsRoot = resolve(process.cwd(), '../../widgets');

test('every published widget is in the default Next.js transpile list', () => {
  const listed = new Set<string>(DEFAULT_TRANSPILE_PACKAGES);
  const missing: string[] = [];
  for (const dir of readdirSync(widgetsRoot)) {
    const manifest = resolve(widgetsRoot, dir, 'package.json');
    if (!existsSync(manifest)) continue;
    const pkg = JSON.parse(readFileSync(manifest, 'utf8')) as { name?: string; private?: boolean };
    if (!pkg.name || pkg.private) continue;
    if (!listed.has(pkg.name)) missing.push(pkg.name);
  }
  assert.deepEqual(missing, [], `add to DEFAULT_TRANSPILE_PACKAGES: ${missing.join(', ')}`);
});
