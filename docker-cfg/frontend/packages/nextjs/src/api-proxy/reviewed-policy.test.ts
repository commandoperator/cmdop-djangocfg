import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compileReviewedBrowserPolicy, reviewedOperationDigest, type ReviewedOperation } from './reviewed-policy';
import { createApiProxyRoute } from './route';

const uuid = '12345678-1234-1234-1234-123456789abc';
const operations = [
  { operationId: 'items.list', method: 'GET', path: '/cfg/items/', query: {
    page: { schema: { type: 'integer', minimum: 1, maximum: 30 } },
    sort: { schema: { type: 'string', enum: ['name', 'recent'] } },
  } },
  { operationId: 'items.detail', method: 'GET', path: '/cfg/items/{id}/',
    pathParameters: { id: { type: 'string', format: 'uuid' } } },
  { operationId: 'items.create', method: 'POST', path: '/cfg/items/' },
] as const satisfies readonly ReviewedOperation[];
const approved = reviewedOperationDigest(operations);

test('reviewed manifest pins semantics, not count or enumeration order', () => {
  assert.equal(reviewedOperationDigest([...operations].reverse()), approved);
  // An earlier unpublished compiler digest cannot silently approve a changed
  // lexical contract, even when the operation list itself is identical.
  const previousApproval = 'd279d8c93b944ef3bc46cd57cb9f98218c2fbba948087ad4dc444f857c833b73';
  assert.throws(() => compileReviewedBrowserPolicy(operations, previousApproval), /approved digest/);
  assert.throws(() => compileReviewedBrowserPolicy([
    { ...operations[0], path: '/cfg/admin/' }, ...operations.slice(1),
  ], approved), /approved digest/);
  assert.throws(() => compileReviewedBrowserPolicy([
    { ...operations[0], query: { page: { schema: { type: 'integer', minimum: 1, maximum: 31 } } } },
    ...operations.slice(1),
  ], approved), /approved digest/);
  assert.throws(() => reviewedOperationDigest([{ operationId: 'bad', method: 'GET', path: '/cfg/{id}/' }]), /Untyped/);
  assert.throws(() => reviewedOperationDigest([operations[0], { ...operations[0], operationId: 'other' }]), /Ambiguous/);
  assert.throws(() => reviewedOperationDigest([operations[0], { ...operations[2], operationId: operations[0].operationId }]), /duplicate/);
});

test('exact observed target policy denies ambiguous path, query, method and unreviewed operations', () => {
  const policy = compileReviewedBrowserPolicy(operations, approved);
  assert.equal(policy.admit('GET', '/api/cfg/items/?page=2&sort=name')?.operationId, 'items.list');
  assert.equal(policy.admit('GET', '/api/cfg/items/' + uuid + '/')?.operationId, 'items.detail');
  const upper = '/cfg/items/' + uuid.toUpperCase() + '/';
  assert.equal(policy.admit('GET', '/api' + upper)?.upstreamPath, upper);
  assert.equal(policy.admit('POST', '/api/cfg/items/')?.operationId, 'items.create');
  for (const target of [
    '/api/cfg/items', '/api/cfg//items/', '/api/cfg/x/../items/',
    '/api/cfg/%2e/items/', '/api/cfg/items/%2f/',
    '/api/cfg/items/' + uuid.replace('a', 'g') + '/', '/api/cfg/items/not-a-uuid/',
    '/api/cfg/items/?', '/api/cfg/items/?page=01', '/api/cfg/items/?page=31',
    '/api/cfg/items/?page=2&page=3', '/api/cfg/items/?Page=2',
    '/api/cfg/items/?%70age=2', '/api/cfg/items/?page=%32',
    '/api/cfg/items/?page=2&', '/api/cfg/items/?sort=unknown',
    '/api/cfg/items/?page=2;sort=name', '/api/cfg/items/?other=1',
    '/api/cfg/openapi/', '/api/admin/', '/api/cfg/items/#bad',
  ]) assert.equal(policy.admit('GET', target), null, target);
  for (const method of ['HEAD', 'OPTIONS', 'TRACE', 'DELETE']) {
    assert.equal(policy.admit(method, '/api/cfg/items/'), null, method);
  }
  assert.equal(policy.admit('POST', '/api/cfg/items/?page=1'), null);
});

test('required query and overlapping operation match fail closed', () => {
  const required = [{ ...operations[0], query: { page: { required: true,
    schema: { type: 'integer', minimum: 1, maximum: 30 } } } }] as const;
  const p = compileReviewedBrowserPolicy(required, reviewedOperationDigest(required));
  assert.equal(p.admit('GET', '/api/cfg/items/'), null);
  assert.ok(p.admit('GET', '/api/cfg/items/?page=1'));
  const overlap = [operations[1], { operationId: 'literal', method: 'GET',
    path: '/cfg/items/' + uuid + '/' }] as const;
  const q = compileReviewedBrowserPolicy(overlap, reviewedOperationDigest(overlap));
  assert.equal(q.admit('GET', '/api/cfg/items/' + uuid + '/'), null);
});


test('reviewed handler admits only the observed operation and forwards exactly its validated target', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('upstream', {
    headers: { 'Cache-Control': 'public, max-age=60', 'Set-Cookie': 'private=1' },
  }));
  const route = createApiProxyRoute({
    internalOrigin: 'http://django-internal:8000',
    reviewed: { operations, approvedSha256: approved },
    publicOrigin: 'https://site.example',
    maxBody: 5,
    visitorHeader: { secret: 'a sufficiently long synthetic test secret', resolve: () => ({
      ip: '192.0.2.3', sessionId: 'synthetic-session', verifiedBot: false,
    }) },
  });
  const send = (path: string, method = 'GET', headers: Record<string, string> = {}, body?: string) =>
    route.GET(new Request('http://internal-next:3000' + path, {
      method, headers: { 'X-Original-URI': '/api/cfg/items/', 'X-Forwarded-Uri': '/api/cfg/items/', ...headers }, body,
    }));
  for (const path of [
    '/api/cfg/x/../admin/', '/api/cfg/%69tems/', '/api/cfg//items/',
    '/api/cfg/items/?page=1&page=2', '/api/cfg/items/?page=31',
    '/api/cfg/items/?unknown=1', '/api/cfg/items/?%70age=2',
    '/api/admin/', '/api/cfg/items/invalid/', '/api/cfg/items/?page=%32',
    '/api/cfg/items/#fragment', '/api/cfg/items/%252fadmin/',
  ]) assert.equal((await send(path)).status, 404, path);
  for (const method of ['HEAD', 'OPTIONS', 'DELETE']) {
    assert.equal((await send('/api/cfg/items/', method)).status, 404, method);
  }
  for (const method of ['HEAD', 'OPTIONS'] as const) {
    const response = await route[method](new Request('https://site.example/api/cfg/items/', { method }));
    assert.equal(response.status, 404);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal(response.headers.get('allow'), null);
  }
  assert.equal((await send('/api/cfg/items/', 'POST', { Origin: 'https://wrong.example', 'X-Forwarded-Host': 'wrong.example' }, 'a')).status, 403);
  assert.equal((await send('/api/cfg/items/', 'POST', { Origin: 'http://internal-next:3000' }, 'a')).status, 403);
  assert.equal((await send('/api/cfg/items/', 'POST', {}, 'a')).status, 403);
  assert.equal((await send('/api/cfg/items/', 'POST', { Origin: 'https://site.example' }, '123456')).status, 413);
  assert.equal((await send('/api/cfg/items/', 'POST', { Origin: 'https://site.example', 'Content-Length': '1' }, '12345')).status, 413);
  assert.equal((await send('/api/cfg/items/', 'POST', { Origin: 'https://site.example', 'Content-Length': '4' }, 'a')).status, 413);
  assert.equal(fetch.mock.callCount(), 0);

  for (const path of ['/api/cfg/items/?page=2', '/api/cfg/x/../items/?page=2']) {
    const good = await send(path, 'GET', {
      Cookie: 'browser=1', 'X-Client-Key': 'forged', 'X-Forwarded-For': '192.0.2.9',
      Authorization: 'Bearer synthetic',
    });
    assert.equal(good.status, 200);
    assert.equal(good.headers.get('cache-control'), 'private, no-store');
    assert.equal(good.headers.get('set-cookie'), null);
    const [target, init] = fetch.mock.calls.at(-1)!.arguments as unknown as [URL, RequestInit];
    assert.equal(String(target), 'http://django-internal:8000/cfg/items/?page=2');
    const upstreamHeaders = new Headers(init.headers);
    for (const name of ['cookie', 'x-forwarded-for', 'x-original-uri', 'x-forwarded-uri']) {
      assert.equal(upstreamHeaders.get(name), null);
    }
    assert.notEqual(upstreamHeaders.get('x-client-key'), 'forged');
    assert.equal(upstreamHeaders.get('authorization'), 'Bearer synthetic');
  }
  assert.equal((await send('/api/cfg/items/', 'POST', { Origin: 'https://site.example' }, '12345')).status, 200);
  assert.equal(fetch.mock.callCount(), 3);
});
