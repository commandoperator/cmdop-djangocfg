import assert from 'node:assert/strict';
import { test } from 'node:test';

// isStaticBuild is read at import: set the flag before loading the factory (this file runs in its own process).
process.env.NEXT_PUBLIC_STATIC_BUILD = 'true';
const load = async () => (await import('./createNextConfig')).createBaseNextConfig;

const quiet = { checkUpdates: false, checkPackages: false } as const;

test('a static export keeps images unoptimized even when the app asks for the optimizer', async () => {
  const createBaseNextConfig = await load();
  const warn = console.warn;
  const said: string[] = [];
  console.warn = (message: string) => { said.push(message); };
  try {
    const config = createBaseNextConfig({ ...quiet, images: { unoptimized: false } });
    assert.equal(config.images?.unoptimized, true);
    assert.ok(said.some((m) => m.includes('static export')));
  } finally {
    console.warn = warn;
  }
});

test('a static export with its own loader keeps the app setting', async () => {
  const createBaseNextConfig = await load();
  const config = createBaseNextConfig({ ...quiet, images: { unoptimized: false, loaderFile: './image-loader.ts' } });
  assert.equal(config.images?.unoptimized, false);
});
