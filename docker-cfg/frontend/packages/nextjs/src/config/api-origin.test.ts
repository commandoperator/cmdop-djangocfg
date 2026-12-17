import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { checkApiOrigin, describeApiOriginProblem, isLocalHost, isNextBuild } from './utils/api-origin-check';

// isDev / isStaticBuild are read at import: this file runs in its own process with neither set.
delete process.env.NEXT_PUBLIC_STATIC_BUILD;
const load = async () => (await import('./createNextConfig')).createBaseNextConfig;

const quiet = { checkUpdates: false, checkPackages: false } as const;
const NEXT_BUILD = ['/usr/bin/node', '/app/node_modules/next/dist/bin/next', 'build'];

const saved = { argv: process.argv, env: { ...process.env } };
afterEach(() => {
  process.argv = saved.argv;
  process.env = { ...saved.env };
});

function env(values: Record<string, string | undefined>): void {
  for (const key of ['NEXT_PUBLIC_API_URL', 'NEXT_PUBLIC_API_PROXY_URL', 'DJANGOCFG_API_ORIGIN_CHECK']) delete process.env[key];
  for (const [key, value] of Object.entries(values)) if (value !== undefined) process.env[key] = value;
}

test('the rule: what ships and what does not', () => {
  const cases: [Parameters<typeof checkApiOrigin>[0], string, string][] = [
    [{}, 'missing', 'none'],
    [{ apiUrl: '' }, 'missing', 'none'],
    [{ apiUrl: '   ' }, 'missing', 'none'],
    [{ apiUrl: 'https://api.example.com' }, 'ok', 'env'],
    [{ apiUrl: '/apix' }, 'ok', 'env'],
    [{ apiUrl: 'api.example.com' }, 'invalid', 'env'],
    [{ apiUrl: '//api.example.com' }, 'invalid', 'env'],
    [{ apiUrl: 'http://127.0.0.1:8000' }, 'local', 'env'],
    [{ staticBuild: true }, 'ok', 'static'],
    [{ proxyUrl: '' }, 'ok', 'proxy'],
    [{ proxyUrl: '/apix', apiUrl: 'http://localhost:8000' }, 'ok', 'proxy'],
    [{ proxyUrl: 'http://localhost:8000' }, 'local', 'proxy'],
    [{ option: 'https://api.example.com' }, 'ok', 'option'],
    [{ option: 'https://api.example.com', apiUrl: 'http://127.0.0.1:8000' }, 'ok', 'option'],
    [{ option: 'http://localhost:8000' }, 'local', 'option'],
    [{ option: '' }, 'missing', 'none'],
    [{ option: false }, 'off', 'option'],
    [{ option: false, apiUrl: 'http://127.0.0.1:8000' }, 'off', 'option'],
  ];
  for (const [input, status, source] of cases) {
    const check = checkApiOrigin(input);
    assert.deepEqual([check.status, check.source], [status, source], JSON.stringify(input));
  }
});

test('local hosts', () => {
  for (const host of ['localhost', 'LOCALHOST', 'app.localhost', '127.0.0.1', '127.1.2.3', '0.0.0.0', '::1', '[::1]']) {
    assert.equal(isLocalHost(host), true, host);
  }
  for (const host of ['api.example.com', 'localhost.example.com', '10.0.0.5', '128.0.0.1', '127.example.com']) {
    assert.equal(isLocalHost(host), false, host);
  }
});

test('only `next build` counts as a build', () => {
  assert.equal(isNextBuild(NEXT_BUILD), true);
  assert.equal(isNextBuild(['node', '/app/node_modules/.bin/next', '--debug', 'build']), true);
  assert.equal(isNextBuild(['node', 'C:\\app\\node_modules\\next\\dist\\bin\\next', 'build']), true);
  assert.equal(isNextBuild(['node', '/app/node_modules/.bin/next', 'dev']), false);
  assert.equal(isNextBuild(['node', '/app/node_modules/.bin/next', 'lint']), false);
  assert.equal(isNextBuild(['node', '/app/node_modules/.bin/next', 'start']), false);
  assert.equal(isNextBuild(['node', '/app/scripts/build.mjs', 'build']), false);
  assert.equal(isNextBuild(['node', '/app/node_modules/tsx/cli.mjs', '--test']), false);
});

test('the messages name the fix', () => {
  const missing = describeApiOriginProblem(checkApiOrigin({}))!;
  assert.match(missing, /API origin is not configured/);
  assert.match(missing, /api: false/);
  assert.match(missing, /BUILD time/);
  assert.match(describeApiOriginProblem(checkApiOrigin({ apiUrl: 'http://127.0.0.1:8000' }))!, /NEXT_PUBLIC_API_URL is "http:\/\/127\.0\.0\.1:8000", a local host/);
  assert.match(describeApiOriginProblem(checkApiOrigin({ option: 'localhost:8000' }))!, /createBaseNextConfig\(\{ api \}\) is "localhost:8000": not an absolute/);
  assert.equal(describeApiOriginProblem(checkApiOrigin({ option: false })), null);
});

test('next build fails without an origin', async () => {
  const createBaseNextConfig = await load();
  env({});
  process.argv = NEXT_BUILD;
  assert.throws(() => createBaseNextConfig(quiet), /No API origin is configured/);
});

test('next build fails on a local origin, from the env or the option', async () => {
  const createBaseNextConfig = await load();
  process.argv = NEXT_BUILD;
  env({ NEXT_PUBLIC_API_URL: 'http://127.0.0.1:8000' });
  assert.throws(() => createBaseNextConfig(quiet), /a local host/);
  env({});
  assert.throws(() => createBaseNextConfig({ ...quiet, api: 'http://localhost:8000' }), /a local host/);
});

test('next build passes with an origin, a proxy, a declared origin or api: false', async () => {
  const createBaseNextConfig = await load();
  process.argv = NEXT_BUILD;
  env({ NEXT_PUBLIC_API_URL: 'https://api.example.com' });
  assert.equal(createBaseNextConfig(quiet).env?.NEXT_PUBLIC_API_URL, 'https://api.example.com');
  env({ NEXT_PUBLIC_API_PROXY_URL: '' });
  assert.doesNotThrow(() => createBaseNextConfig(quiet));
  env({});
  assert.doesNotThrow(() => createBaseNextConfig({ ...quiet, api: false }));
});

test('a declared origin is checked and baked when the variable is empty', async () => {
  const createBaseNextConfig = await load();
  process.argv = NEXT_BUILD;
  env({});
  const config = createBaseNextConfig({ ...quiet, api: 'https://api.example.com/' });
  assert.equal(config.env?.NEXT_PUBLIC_API_URL, 'https://api.example.com');
  assert.equal('api' in config, false, 'the option must not reach Next');
  env({ NEXT_PUBLIC_API_URL: 'https://api.env.example' });
  assert.equal(createBaseNextConfig({ ...quiet, api: 'https://api.example.com' }).env?.NEXT_PUBLIC_API_URL, 'https://api.env.example');
});

test('DJANGOCFG_API_ORIGIN_CHECK=warn downgrades the failure', async () => {
  const createBaseNextConfig = await load();
  process.argv = NEXT_BUILD;
  env({ NEXT_PUBLIC_API_URL: 'http://127.0.0.1:8000', DJANGOCFG_API_ORIGIN_CHECK: 'warn' });
  assert.doesNotThrow(() => createBaseNextConfig(quiet));
});

test('outside next build nothing throws', async () => {
  const createBaseNextConfig = await load();
  process.argv = ['node', '/app/node_modules/.bin/next', 'lint'];
  env({});
  assert.doesNotThrow(() => createBaseNextConfig(quiet));
  env({ NEXT_PUBLIC_API_URL: 'http://127.0.0.1:8000' });
  assert.doesNotThrow(() => createBaseNextConfig(quiet));
});
