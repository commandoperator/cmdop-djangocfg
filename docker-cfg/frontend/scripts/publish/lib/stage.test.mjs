import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { stage, stageDir, publishOne } from './stage.mjs';

test('stage excludes private trees before copying, preserves source and rehearses with npm pack only', async () => {
  const root = mkdtempSync(join(tmpdir(), 'djangocfg-stage-test-'));
  try {
    const dir = join(root, 'packages', 'sample');
    const member = { name: '@djangocfg/sample', version: '1.2.3', short: 'sample', group: 'packages', dir };
    const ws = { rootDir: root, config: { tmpDir: '.stage' } };
    const source = JSON.stringify({ name: member.name, version: member.version, files: ['src'], dependencies: { '@djangocfg/api': 'workspace:*' } });
    const files = {
      'package.json': source, 'src/index.js': 'export const ok = true;',
      'src/.private/secret.txt': 'synthetic', 'src/@dev/notes.md': 'synthetic',
      'src/nested/public.js': 'export const publicValue = 1;',
      'node_modules/old/index.js': 'old', 'dist/stale.js': 'old', '.turbo/cache': 'old',
      '@sources/source.txt': 'synthetic',
    };
    for (const [path, body] of Object.entries(files)) {
      const dest = join(dir, path);
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, body);
    }
    stage(ws, [member], new Map([['@djangocfg/api', '2.1.689']]));
    const dest = stageDir(ws, member);
    assert.deepEqual(readdirSync(dest).sort(), ['package.json', 'src']);
    assert.deepEqual(readdirSync(join(dest, 'src')).sort(), ['index.js', 'nested']);
    assert.equal(JSON.parse(readFileSync(join(dest, 'package.json'))).dependencies['@djangocfg/api'], '^2.1.689');
    assert.equal(readFileSync(join(dir, 'package.json'), 'utf8'), source);
    assert.equal(existsSync(join(dir, 'src/.private/secret.txt')), true);
    const result = await publishOne(ws, member, { dryRun: true });
    assert.equal(result.ok, true, result.out);
    const [packed] = JSON.parse(result.out);
    assert.equal(packed.name, member.name);
    assert.equal(packed.version, member.version);
    assert.deepEqual(packed.files.map(f => f.path).sort(), ['package.json', 'src/index.js', 'src/nested/public.js']);
    assert.equal(readdirSync(dest).some(name => name.endsWith('.tgz')), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
