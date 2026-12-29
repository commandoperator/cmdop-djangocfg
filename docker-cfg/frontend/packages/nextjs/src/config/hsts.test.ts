import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createBaseNextConfig, type BaseNextConfigOptions } from './createNextConfig';

async function sent(options: Partial<BaseNextConfigOptions> = {}) {
  const rules = await createBaseNextConfig({ checkUpdates: false, checkPackages: false, api: false, ...options }).headers!();
  return rules.flatMap((rule) => rule.headers.filter((h) => h.key.toLowerCase() === 'strict-transport-security').map((h) => ({ value: h.value, has: rule.has })));
}

test('a production build tells the browser to keep to https for a day, on an https request alone', async () => {
  assert.deepEqual(await sent(), [{ value: 'max-age=86400', has: [{ type: 'header', key: 'x-forwarded-proto', value: 'https' }] }]);
});

test('a project raises it, or sends none', async () => {
  assert.equal((await sent({ hsts: { maxAge: 31_536_000 } }))[0]?.value, 'max-age=31536000');
  assert.deepEqual(await sent({ hsts: false }), []);
});

test("the project's own header comes last, so Next sends that one", async () => {
  const own = await sent({ headers: async () => [{ source: '/:path*', headers: [{ key: 'Strict-Transport-Security', value: 'max-age=5' }] }] });
  assert.equal(own.at(-1)?.value, 'max-age=5');
});
