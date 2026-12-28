import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { keepTranslatedPageAlive } from './index';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('the server is left alone', () => {
  assert.doesNotThrow(keepTranslatedPageAlive);
});

test('the entry loads the library and nothing else', () => {
  const imports = [...read('./index.ts').matchAll(/^import .* from '([^']+)';/gm)].map((found) => found[1]);
  assert.deepEqual(imports, ['translation-resilience']);
});

test('one exact version for both packages: whoever raises it has read the whole difference', () => {
  const pinned = (path: string) => JSON.parse(read(path)).dependencies['translation-resilience'];
  assert.match(pinned('../../package.json'), /^\d+\.\d+\.\d+$/);
  assert.equal(pinned('../../package.json'), pinned('../../../layouts/package.json'));
});
