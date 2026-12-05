import assert from 'node:assert/strict';
import { test } from 'node:test';

import { keepMissing, checkMissing, assertPublishContext } from './missing.mjs';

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


test('immutable tagged plan reads exact selected versions in a bounded parallel batch', async () => {
  const rows = Array.from({ length: 21 }, (_, i) => row(String(i), null, i !== 20));
  let active = 0;
  let peak = 0;
  const calls = [];
  const result = await checkMissing(rows, {
    check: async (name, version) => {
      assert.equal(version, '1.0.0');
      calls.push(name);
      peak = Math.max(peak, ++active);
      await new Promise((resolve) => setImmediate(resolve));
      active--;
      return Number(name) % 2 === 0;
    },
  });
  assert.equal(peak, 8);
  assert.equal(calls.length, 20);
  assert.deepEqual(result.filter((r) => r.publish).map((r) => r.member.name),
    ['1', '3', '5', '7', '9', '11', '13', '15', '17', '19']);
  await assert.rejects(checkMissing([row('unknown', null)], { check: async () => null }),
    /Registry unreachable.*unknown/);
});


test('real publishing is limited to the immutable trusted workflow; dry-run never authorizes upload', () => {
  const ws = { members: [{ name: '@djangocfg/api', version: '2.1.689' }] };
  const opts = { bump: 'none', registry: true, build: true, only: [], skip: [] };
  const repo = 'commandoperator/cmdop-djangocfg';
  const ref = 'refs/tags/npm-v2.1.689';
  const env = {
    GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: repo, GITHUB_REF: ref,
    GITHUB_WORKFLOW_REF: repo + '/.github/workflows/npm-publish.yml@' + ref,
    ACTIONS_ID_TOKEN_REQUEST_URL: 'synthetic', ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'synthetic',
  };
  assert.doesNotThrow(() => assertPublishContext(ws, opts, env));
  assert.doesNotThrow(() => assertPublishContext(ws, { ...opts, dryRun: true }, {}));
  for (const changes of [
    { GITHUB_ACTIONS: 'false' }, { GITHUB_REPOSITORY: 'another/repo' },
    { GITHUB_REF: 'refs/heads/main' }, { GITHUB_WORKFLOW_REF: 'another-workflow' },
    { ACTIONS_ID_TOKEN_REQUEST_TOKEN: '' },
  ]) assert.throws(() => assertPublishContext(ws, opts, { ...env, ...changes }), /canonical immutable/);
  for (const changes of [{ bump: 'patch' }, { build: false }, { registry: false }, { only: ['api'] }]) {
    assert.throws(() => assertPublishContext(ws, { ...opts, ...changes }, env), /complete committed workspace/);
  }
  assert.throws(() => assertPublishContext({ members: [...ws.members, ...ws.members] }, opts, env), /duplicate/);
  assert.throws(() => assertPublishContext({ members: [{ ...ws.members[0], version: '2.1.690' }] }, opts, env), /canonical immutable/);
});
