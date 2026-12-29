import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const root = join(__dirname, '../../..');
// It measures the built files. `pnpm test` at the root builds them first; a run without them has nothing to measure.
const built = ['packages/api/dist/index.mjs', 'packages/i18n/dist/index.mjs'].every((file) => existsSync(join(root, file)));

/** What a page for visitors downloads from our packages; the budgets stand in the script. */
it.skipIf(!built)('a public page stays within its budget', () => {
  const run = () => execFileSync(process.execPath, [join(root, 'scripts/page-weight.mjs'), '--check'], { encoding: 'utf8', stdio: 'pipe' });
  expect(run).not.toThrow();
}, 60_000);
