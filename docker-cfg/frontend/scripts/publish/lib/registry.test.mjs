import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VISIBILITY_TIMEOUT_MS, waitForRegistryVisibility, isOnRegistry } from './registry.mjs';

const member = (name) => ({ name, version: '2.1.678' });
function clock() {
  let time = 0;
  return { now: () => time, sleep: async (ms) => { time += ms; }, advance: (ms) => { time += ms; } };
}

test('a version appearing after the old six-minute window is confirmed without retrying uploads', async () => {
  const time = clock();
  const calls = [];
  const progress = [];
  const result = await waitForRegistryVisibility([member('ui-core'), member('nextjs')], {
    ...time,
    check: async (name, version) => {
      assert.equal(version, '2.1.678'); calls.push(name);
      return name === 'ui-core' || time.now() >= 420_000;
    },
    onProgress: (state) => progress.push(state),
  });
  assert.equal(VISIBILITY_TIMEOUT_MS, 900_000);
  assert.deepEqual(result.pending, []);
  assert.equal(result.elapsedMs, 420_000);
  assert.equal(calls.filter((name) => name === 'ui-core').length, 1);
  assert.deepEqual(progress, [{ confirmed: 1, pending: 1 }, { confirmed: 2, pending: 0 }]);
});

test('404 and unknown responses remain pending, never count as verified', async () => {
  const time = clock();
  const members = [member('missing'), member('unreachable')];
  const result = await waitForRegistryVisibility(members, {
    ...time, timeoutMs: 25_000, intervalMs: 10_000,
    check: async (name) => name === 'missing' ? false : null,
  });
  assert.deepEqual(result.pending, members);
  assert.equal(result.elapsedMs, 25_000);
  assert.equal(result.attempts, 4);
});

test('probe duration counts toward the wall-clock budget', async () => {
  const time = clock();
  const result = await waitForRegistryVisibility([member('slow')], {
    ...time, timeoutMs: 25_000, intervalMs: 10_000,
    check: async () => { time.advance(20_000); return null; },
  });
  assert.equal(result.attempts, 2);
  assert.equal(result.elapsedMs, 45_000);
  assert.equal(result.pending.length, 1);
});

test('already visible and empty batches do not wait', async () => {
  const time = clock();
  const result = await waitForRegistryVisibility([member('ready')], { ...time, check: async () => true });
  assert.deepEqual(result.pending, []);
  assert.equal(result.elapsedMs, 0);
  assert.equal(result.attempts, 1);
  const empty = await waitForRegistryVisibility([], { ...time, check: async () => { throw new Error('unexpected probe'); } });
  assert.equal(empty.attempts, 0);
});


test('exact public registry read checks name, version and artifact integrity', async () => {
  const name = '@djangocfg/api';
  const version = '2.1.689';
  const doc = { name, version, dist: { integrity: 'sha512-synthetic' } };
  const read = async (body, status = 200) => isOnRegistry(name, version, {
    fetchImpl: async (url, options) => {
      assert.equal(url, 'https://registry.npmjs.org/%40djangocfg%2Fapi/2.1.689');
      assert.equal(options.redirect, 'error');
      return new Response(JSON.stringify(body), { status });
    },
  });
  assert.equal(await read(doc), true);
  assert.equal(await read({}, 404), false);
  assert.equal(await read({}, 429), null);
  assert.equal(await read({}, 503), null);
  assert.equal(await read({ ...doc, name: '@djangocfg/wrong' }), null);
  assert.equal(await read({ ...doc, version: '2.1.688' }), null);
  assert.equal(await read({ ...doc, dist: {} }), null);
  assert.equal(await isOnRegistry(name, version, {
    fetchImpl: async () => { throw new Error('offline'); },
  }), null);
  assert.equal(await isOnRegistry(name, version, {
    fetchImpl: async () => new Response('not JSON'),
  }), null);
  assert.equal(await isOnRegistry('https://other.example', version, {
    fetchImpl: async () => { throw new Error('must not fetch'); },
  }), null);
});
