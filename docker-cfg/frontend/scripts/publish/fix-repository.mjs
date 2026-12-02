#!/usr/bin/env node
/**
 * Point every published package's `repository.directory` at its path in the
 * public repository: `docker-cfg/frontend/<group>/<dir>`.
 *
 * The public mirror moved from `solution/projects/frontend/` to
 * `docker-cfg/frontend/`. The mirror rewrites the field when it exports, so
 * packages published from the mirror carry the new path; the source must match,
 * or `bump` (which compares a local pack with the npm tarball) sees every widget
 * as changed after the first release from the mirror.
 *
 *   node scripts/publish/fix-repository.mjs           rewrite (idempotent)
 *   node scripts/publish/fix-repository.mjs --check   list what is wrong, exit 1 if anything is
 *
 * Only the `directory` value changes; the file keeps its formatting.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import config from '../../publish.config.mjs';
import { loadWorkspace } from './lib/workspace.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PUBLIC_PREFIX = 'docker-cfg/frontend';
const check = process.argv.includes('--check');

const ws = loadWorkspace(ROOT, config);
const wrong = [];
for (const m of ws.members) {
  const want = `${PUBLIC_PREFIX}/${relative(ROOT, m.dir).split('\\').join('/')}`;
  const have = m.pkg.repository?.directory;
  if (have === want) continue;
  if (typeof m.pkg.repository !== 'object' || have === undefined) {
    wrong.push(`${m.name}: no repository.directory (add it by hand: "${want}")`);
    continue;
  }
  wrong.push(`${m.name}: ${have} → ${want}`);
  if (check) continue;
  const file = join(m.dir, 'package.json');
  const raw = readFileSync(file, 'utf8');
  const next = raw.replace(/("directory"\s*:\s*")[^"]*(")/, `$1${want}$2`);
  if (next === raw || JSON.parse(next).repository?.directory !== want) {
    throw new Error(`${m.name}: could not rewrite repository.directory`);
  }
  writeFileSync(file, next);
}

if (!wrong.length) console.log(`✓ ${ws.members.length} package(s): repository.directory already under ${PUBLIC_PREFIX}/`);
else console.log(`${check ? 'Wrong' : 'Rewrote'} ${wrong.length} of ${ws.members.length}:\n  ${wrong.join('\n  ')}`);
process.exit(check && wrong.length ? 1 : 0);
