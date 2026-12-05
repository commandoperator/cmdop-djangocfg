import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test } from 'node:test';

import { writeVersion } from './workspace.mjs';

const tempDirs = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

test('source preparation changes only the explicitly selected version', () => {
  const root = mkdtempSync(join(tmpdir(), 'djangocfg-publish-test-'));
  tempDirs.push(root);
  const file = join(root, 'package.json');
  const raw = '{\n  "name": "@djangocfg/example",\n  "version": "1.2.3",\n  "private": false\n}\n';
  writeFileSync(file, raw);
  const member = { dir: root, name: '@djangocfg/example', version: '1.2.3', pkg: JSON.parse(raw) };
  writeVersion(member, '1.2.4');
  assert.equal(readFileSync(file, 'utf8'), raw.replace('1.2.3', '1.2.4'));
  assert.equal(member.version, '1.2.4');
  assert.equal(member.pkg.version, '1.2.4');
});
