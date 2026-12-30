import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createBaseNextConfig, type BaseNextConfigOptions } from './createNextConfig';

const make = (options: Partial<BaseNextConfigOptions> = {}) => createBaseNextConfig({ checkUpdates: false, checkPackages: false, api: false, ...options });
const rule = (key: string, value: string) => async () => [{ source: '/:path*', headers: [{ key, value }] }];

/** What a page gets, as Next sends it: of one name the last. */
async function page(options: Partial<BaseNextConfigOptions> = {}) {
  const rules = await make(options).headers!();
  return Object.fromEntries(rules.filter((r) => r.source === '/:path*').flatMap((r) => r.headers.map((h) => [h.key, h.value])));
}

test("a project's own header stands beside ours", async () => {
  const sent = await page({ headers: rule('X-Robots-Tag', 'noai') });
  assert.equal(sent['X-Robots-Tag'], 'noai');
  assert.equal(sent['X-Frame-Options'], 'DENY');
  assert.equal(sent['X-Content-Type-Options'], 'nosniff');
  assert.equal(sent['Referrer-Policy'], 'strict-origin-when-cross-origin');
  assert.equal(sent['Strict-Transport-Security'], 'max-age=86400');
});

test('of one name the project wins', async () => {
  assert.equal((await page({ headers: rule('X-Frame-Options', 'SAMEORIGIN') }))['X-Frame-Options'], 'SAMEORIGIN');
});

test('the policy is only watched in an app that never had it, until the app says so', async () => {
  const headers = rule('X-Robots-Tag', 'noai');
  const watched = await page({ headers });
  assert.equal(watched['Content-Security-Policy'], undefined);
  assert.match(watched['Content-Security-Policy-Report-Only']!, /object-src 'none'/);
  assert.doesNotMatch(watched['Content-Security-Policy-Report-Only']!, /frame-ancestors/);
  const enforced = await page({ headers, csp: { enforce: true } });
  assert.match(enforced['Content-Security-Policy']!, /frame-ancestors 'none'/);
  assert.equal(enforced['Content-Security-Policy-Report-Only'], undefined);
  assert.match((await page())['Content-Security-Policy']!, /object-src 'none'/); // no headers() of its own: as before
  assert.match((await page({ csp: { enforce: false } }))['Content-Security-Policy-Report-Only']!, /object-src/);
});

test('an app with a policy of its own gets no second one', async () => {
  const sent = await page({ headers: rule('Content-Security-Policy', "default-src 'self'") });
  assert.equal(sent['Content-Security-Policy'], "default-src 'self'");
  assert.equal(sent['Content-Security-Policy-Report-Only'], undefined);
});

test('a policy of its own for one address leaves the other pages watched', async () => {
  const headers = async () => [{ source: '/connect/github', headers: [{ key: 'Content-Security-Policy', value: "default-src 'none'" }] }];
  assert.match((await page({ headers }))['Content-Security-Policy-Report-Only']!, /object-src 'none'/);
  const rules = await make({ headers, csp: { enforce: true } }).headers!();
  assert.equal(rules.at(-1)!.source, '/connect/github'); // the last of one name is sent, so there the project's own holds
  for (const source of ['/(.*)', '/:path*', '/((?!api).*)']) {
    const all = async () => [{ source, headers: [{ key: 'content-security-policy', value: "default-src 'self'" }] }];
    assert.equal((await page({ headers: all }))['Content-Security-Policy-Report-Only'], undefined, source);
  }
});

test('who may frame the app is enforced also while the policy is watched', async () => {
  const sent = await page({ headers: rule('X-Robots-Tag', 'noai'), allowIframeFrom: ['https://app.example.com'] });
  assert.equal(sent['Content-Security-Policy'], "frame-ancestors 'self' https://app.example.com");
});

test('redirects and webpack of a project stand beside ours, and no option of ours reaches Next', async () => {
  const seen: unknown[] = [];
  const config = make({
    hsts: { maxAge: 60 },
    redirects: async () => [{ source: '/a', destination: '/b', permanent: true }],
    webpack: (given) => { seen.push(given.cache); return given; },
  });
  assert.deepEqual((await config.redirects!()).map((r) => r.source), ['/:path*(//)/:rest*', '//', '/a']);
  config.webpack!({} as never, { isServer: true, dev: false } as never);
  assert.deepEqual(seen, [{ type: 'filesystem', buildDependencies: {} }]);
  assert.equal('hsts' in config, false);
});

test('sounds, recordings and the workers of a map are not refused', async () => {
  const policy = (await page({ csp: { enforce: true, mediaSrc: ['https://media.example'], workerSrc: ['https://worker.example'] } }))['Content-Security-Policy']!;
  const parts = Object.fromEntries(policy.split('; ').map((part) => [part.split(' ')[0], part]));
  for (const word of ["'self'", 'data:', 'blob:', 'https:', 'https://media.example']) assert.ok(parts['media-src']!.split(' ').includes(word), word);
  assert.equal(parts['worker-src'], "worker-src 'self' blob: https://worker.example");
  assert.doesNotMatch(parts['script-src']!, /blob:/);
});
