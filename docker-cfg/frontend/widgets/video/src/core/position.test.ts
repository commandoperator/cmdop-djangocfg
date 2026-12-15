// Run: node --experimental-strip-types --test src/core/position.test.ts
import assert from 'node:assert/strict';
import { test } from 'vitest';

import { hasPosition, positionOf } from './position';

test('an element with its metadata is trusted', () => {
  assert.equal(hasPosition({ readyState: 1, currentTime: 0 }), true);
  assert.equal(positionOf({ readyState: 4, currentTime: 1234 }, 99), 1234);
});

test('the 0 of a reloaded element without metadata is not the viewer\'s second', () => {
  assert.equal(hasPosition({ readyState: 0, currentTime: 0 }), false);
  assert.equal(positionOf({ readyState: 0, currentTime: 0 }, 1234), 1234);
});

test('an engine handle that does not say its readyState is trusted', () => {
  assert.equal(positionOf({ currentTime: 77 }, 1), 77);
});
