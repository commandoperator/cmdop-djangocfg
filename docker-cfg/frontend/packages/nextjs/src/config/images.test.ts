import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createBaseNextConfig } from './createNextConfig';

const quiet = { checkUpdates: false, checkPackages: false } as const;

test('images stay unoptimized by default', () => {
  assert.equal(createBaseNextConfig(quiet).images?.unoptimized, true);
});

test('a server app opts in to the optimizer with the native key, keeping its other image settings', () => {
  const config = createBaseNextConfig({
    ...quiet,
    images: {
      unoptimized: false,
      remotePatterns: [{ protocol: 'https', hostname: 'media.example.com' }],
      minimumCacheTTL: 86_400,
    },
  });
  assert.equal(config.images?.unoptimized, false);
  assert.equal(config.images?.remotePatterns?.length, 1);
  assert.equal(config.images?.minimumCacheTTL, 86_400);
});
