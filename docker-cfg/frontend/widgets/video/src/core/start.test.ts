// Run: node --experimental-strip-types --test src/core/start.test.ts
import assert from 'node:assert/strict';
import { test } from 'vitest';

import { startSeek } from './start';

test('no wanted start: the element stays where it is', () => {
  assert.equal(startSeek(0, 0), null);
  assert.equal(startSeek(0, Number.NaN), null);
  assert.equal(startSeek(12, -3), null);
});

test('a resume moves an element that sits at 0', () => {
  assert.equal(startSeek(0, 5237), 5237);
});

test('an engine that already started there is left alone', () => {
  assert.equal(startSeek(5236.4, 5237), null);
  assert.equal(startSeek(5237, 5237), null);
});
