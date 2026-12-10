import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';

import { DEFAULT_TRANSPILE_PACKAGES } from './constants';
import { createBaseNextConfig } from './createNextConfig';

const realtimeRoot = resolve(process.cwd(), '../realtime');
const realtimePackage = JSON.parse(
  readFileSync(resolve(realtimeRoot, 'package.json'), 'utf8')
) as { exports: Record<string, { import: string }> };

test('source-only Realtime entrypoints are in the default Next.js transpile list', () => {
  for (const entry of ['.', './react']) {
    const source = realtimePackage.exports[entry]?.import;
    assert.ok(source, `Realtime export ${entry} must exist`);
    assert.ok(source.endsWith('.ts') || source.endsWith('.tsx'));
    assert.ok(readFileSync(resolve(realtimeRoot, source)).length > 0);
  }
  assert.ok(
    (DEFAULT_TRANSPILE_PACKAGES as readonly string[]).includes('@djangocfg/realtime'),
    'published Realtime is TypeScript source, so Next.js must transpile it'
  );
});

test('createBaseNextConfig preserves Realtime and user-provided transpilation', () => {
  const config = createBaseNextConfig({
    checkUpdates: false,
    checkPackages: false,
    transpilePackages: ['my-app-source'],
  });
  assert.ok(config.transpilePackages?.includes('@djangocfg/realtime'));
  assert.ok(config.transpilePackages?.includes('my-app-source'));
});


test('factory without runtimeCache preserves native caller cache settings', () => {
  const config = createBaseNextConfig({
    cacheMaxMemorySize: 1234,
    cacheHandler: './existing-handler.cjs',
    experimental: { isrFlushToDisk: true },
  });
  assert.equal(config.cacheMaxMemorySize, 1234);
  assert.equal(config.cacheHandler, './existing-handler.cjs');
  assert.equal(config.experimental?.isrFlushToDisk, true);
  assert.equal('runtimeCache' in config, false);
});

test('factory with no runtimeCache adds no new payload or disk defaults', () => {
  const config = createBaseNextConfig();
  assert.equal(config.cacheMaxMemorySize, undefined);
  assert.equal(config.experimental?.isrFlushToDisk, undefined);
  assert.equal('runtimeCache' in config, false);
});
