import assert from 'node:assert/strict';
import { test } from 'node:test';

import { applyRuntimeCachePolicy, type RuntimeCachePolicy } from './policy';

import type { NextConfig } from 'next';

const base = { output: 'standalone', experimental: { cpus: 2 } } satisfies NextConfig;
const policy = { mode: 'memory-only', maxPayloadBytes: 2 * 1024 * 1024 } satisfies RuntimeCachePolicy;
const context = { production: true, staticBuild: false, nextVersion: '16.4.6' };

test('memory-only sets native payload flags without changing unrelated configuration', () => {
  for (const nextVersion of ['16.4.6', '16.5.1']) {
    const result = applyRuntimeCachePolicy(base, policy, { ...context, nextVersion });
    assert.equal(result.cacheMaxMemorySize, policy.maxPayloadBytes);
    assert.deepEqual(result.experimental, { cpus: 2, isrFlushToDisk: false });
    assert.equal(result.output, 'standalone');
    assert.deepEqual(base, { output: 'standalone', experimental: { cpus: 2 } });
    assert.equal('runtimeCache' in result, false);
  }
});

test('matching native overrides are preserved', () => {
  const config: NextConfig = {
    ...base, cacheMaxMemorySize: policy.maxPayloadBytes,
    experimental: { ...base.experimental, isrFlushToDisk: false },
  };
  assert.deepEqual(applyRuntimeCachePolicy(config, policy, context), config);
});

test('refuses missing, unknown, fractional or nonpositive payload budgets', () => {
  for (const bytes of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => applyRuntimeCachePolicy(base, { ...policy, maxPayloadBytes: bytes }, context),
      /positive integer/);
  }
  assert.throws(() => applyRuntimeCachePolicy(base, null as unknown as RuntimeCachePolicy, context), /positive integer/);
  assert.throws(() => applyRuntimeCachePolicy(base, { mode: 'unknown' } as unknown as RuntimeCachePolicy, context), /positive integer/);
});

test('refuses additional fields that might imply a metadata limit', () => {
  assert.throws(() => applyRuntimeCachePolicy(base, { ...policy, maxRouteKeys: 100 } as RuntimeCachePolicy, context), /unknown policy option/);
});

test('refuses development, static exports and non-standalone output', () => {
  assert.throws(() => applyRuntimeCachePolicy(base, policy, { ...context, production: false }), /production standalone/);
  assert.throws(() => applyRuntimeCachePolicy(base, policy, { ...context, staticBuild: true }), /production standalone/);
  for (const config of [{}, { output: 'export' }] satisfies NextConfig[]) {
    assert.throws(() => applyRuntimeCachePolicy(config, policy, context), /production standalone/);
  }
});

test('refuses unqualified, missing and prerelease Next versions', () => {
  for (const nextVersion of [null, '16.4.5', '16.5.2', '16.5.1-canary.1', '^16.4.6']) {
    assert.throws(() => applyRuntimeCachePolicy(base, policy, { ...context, nextVersion }), /not qualified/);
  }
});

test('refuses competing handler, Cache Components and adapter contracts', () => {
  const configs: NextConfig[] = [
    { cacheHandler: './handler.cjs' },
    { cacheHandlers: { default: './handler.cjs' } },
    { experimental: { cacheHandlers: { remote: './handler.cjs' } } },
    { cacheComponents: true },
    { experimental: { cacheComponents: true } },
    { experimental: { ppr: true } },
    { experimental: { useCache: true } },
    { adapterPath: './adapter.js' },
  ];
  assert.throws(() => applyRuntimeCachePolicy(base, policy, { ...context, adapterFromEnvironment: true }), /custom deployment adapter/);
  for (const config of configs) {
    assert.throws(() => applyRuntimeCachePolicy({ ...base, ...config }, policy, context),
      /custom cache handlers|custom deployment adapter/);
  }
});

test('refuses conflicting native payload or disk options', () => {
  for (const cacheMaxMemorySize of [0, policy.maxPayloadBytes + 1]) {
    assert.throws(() => applyRuntimeCachePolicy({ ...base, cacheMaxMemorySize }, policy, context), /cacheMaxMemorySize conflicts/);
  }
  assert.throws(() => applyRuntimeCachePolicy({ ...base, experimental: { isrFlushToDisk: true } }, policy, context), /isrFlushToDisk conflicts/);
});
