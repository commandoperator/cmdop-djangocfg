import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';

import { createApiProxyRoute } from './route';

const secret = 'only a sufficiently long test secret';
const allow = [
  { method: 'GET', path: '/cfg/items/{id}/' },
  { method: 'POST', path: '/cfg/items/' },
  { method: 'GET', path: '/cfg/public/' },
] as const;

function route(options = {}) {
  return createApiProxyRoute({
    internalOrigin: 'http://django-internal:8000',
    allow,
    maxBody: 5,
    timeoutMs: 50,
    visitorHeader: {
      secret,
      resolve: () => ({ ip: '192.0.2.3', sessionId: 'session-1', verifiedBot: false }),
    },
    ...options,
  });
}

function request(path: string, init?: RequestInit) {
  return new Request('https://site.example/api' + path, init);
}

test('unlisted paths are hidden and only listed methods may call Django', async () => {
  const handler = route();
  assert.equal((await handler.GET(request('/admin/'))).status, 404);
  assert.equal((await handler.GET(request('/cfg/items/%252fsecret/'))).status, 404);
  const response = await handler.DELETE(request('/cfg/items/7/', { method: 'DELETE' }));
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET');
});

test('forwards approved headers and signs the trusted visitor instead of accepting client identity', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('ok', {
    headers: { 'Set-Cookie': 'internal=1', 'Cache-Control': 'public, max-age=60' },
  }));
  const response = await route().GET(request('/cfg/items/7/?q=a', { headers: {
    Cookie: 'customer=1', Authorization: 'Bearer token', 'X-Forwarded-For': '192.0.2.4',
    'X-Real-IP': '192.0.2.5', 'X-Client-Key': 'forged', 'Accept-Language': 'en',
  } }));
  const [url, init] = fetch.mock.calls[0]!.arguments as unknown as [URL, RequestInit];
  assert.equal(String(url), 'http://django-internal:8000/cfg/items/7/?q=a');
  const headers = new Headers(init.headers);
  for (const name of ['cookie', 'x-forwarded-for', 'x-real-ip']) assert.equal(headers.has(name), false);
  assert.equal(headers.get('authorization'), 'Bearer token');
  assert.equal(headers.get('accept-language'), 'en');
  const [payload, signature] = headers.get('x-client-key')!.split('.') as [string, string];
  assert.equal(signature, createHmac('sha256', secret).update(payload).digest('base64url'));
  assert.equal(JSON.parse(Buffer.from(payload, 'base64url').toString()).ip, '192.0.2.3');
  assert.equal(response.headers.get('set-cookie'), null);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(await response.text(), 'ok');
});

test('checks exact Origin on unsafe methods and bounds the actual request body', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('done', { status: 201 }));
  const handler = route();
  for (const origin of [undefined, 'https://another.example', 'https://site.example.evil']) {
    const headers = origin ? { Origin: origin } : undefined;
    assert.equal((await handler.POST(request('/cfg/items/', { method: 'POST', headers }))).status, 403);
  }
  const send = (body: string) => handler.POST(request('/cfg/items/', {
    method: 'POST', headers: { Origin: 'https://site.example' }, body,
  }));
  const declared = request('/cfg/items/', {
    method: 'POST', headers: { Origin: 'https://site.example', 'Content-Length': '6' }, body: 'a',
  });
  assert.equal((await handler.POST(declared)).status, 413);
  assert.equal((await send('123456')).status, 413);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal((await send('12345')).status, 201);
});

test('bounds fetch time and returns a generic gateway error', async t => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('django-internal:8000'); });
  const response = await route().GET(request('/cfg/items/1/'));
  assert.equal(response.status, 502);
  assert.equal(await response.text(), 'Bad gateway');
});

test('explicit public entries retain upstream public caching only for anonymous responses', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('ok', {
    headers: { 'Cache-Control': 'public, s-maxage=60' },
  }));
  const handler = route({ publicEntries: [allow[2]] });
  assert.equal((await handler.GET(request('/cfg/public/'))).headers.get('cache-control'), 'public, s-maxage=60');
  assert.equal((await handler.GET(request('/cfg/public/', { headers: { Authorization: 'Bearer x' } })))
    .headers.get('cache-control'), 'private, no-store');
});
