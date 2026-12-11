import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createBaseNextConfig } from './createNextConfig';

test('native memory-only flags pass through without replacing other options', () => {
  const config = createBaseNextConfig({
    checkUpdates: false,
    checkPackages: false,
    output: 'standalone',
    cacheMaxMemorySize: 50 * 1024 * 1024,
    experimental: { isrFlushToDisk: false, cpus: 2 },
    trailingSlash: false,
  });
  assert.equal(config.output, 'standalone');
  assert.equal(config.cacheMaxMemorySize, 50 * 1024 * 1024);
  assert.equal(config.experimental?.isrFlushToDisk, false);
  assert.equal(config.experimental?.cpus, 2);
  assert.equal(config.trailingSlash, false);
});

test('native caller cache settings and custom handlers remain caller-owned', () => {
  const config = createBaseNextConfig({
    checkUpdates: false,
    checkPackages: false,
    cacheMaxMemorySize: 1234,
    cacheHandler: './existing-handler.cjs',
    experimental: { isrFlushToDisk: true },
  });
  assert.equal(config.cacheMaxMemorySize, 1234);
  assert.equal(config.cacheHandler, './existing-handler.cjs');
  assert.equal(config.experimental?.isrFlushToDisk, true);
});

test('factory adds no global payload or disk-flush defaults', () => {
  const config = createBaseNextConfig({ checkUpdates: false, checkPackages: false });
  assert.equal(config.cacheMaxMemorySize, undefined);
  assert.equal(config.experimental?.isrFlushToDisk, undefined);
});
