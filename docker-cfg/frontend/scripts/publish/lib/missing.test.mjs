import assert from 'node:assert/strict';
import { test } from 'node:test';

import { keepMissing } from './missing.mjs';

const row = (name, onNpm, publish = true) => ({ member: { name }, from: '1.0.0', to: '1.0.0', publish, onNpm });

test('only versions npm lacks stay selected', () => {
  const rows = keepMissing([row('a', true), row('b', false), row('c', true, false)]);
  assert.deepEqual(rows.map((r) => r.publish), [false, true, false]);
  assert.equal(rows[0].skipReason, 'skip: already on npm');
  assert.equal(rows[2].skipReason, undefined);
});

test('an unknown registry answer is fatal, not a skip', () => {
  assert.throws(() => keepMissing([row('a', false), row('b', null)]), /Registry unreachable.*b/);
});

test('an unselected row with an unknown answer is ignored', () => {
  assert.doesNotThrow(() => keepMissing([row('a', null, false)]));
});
