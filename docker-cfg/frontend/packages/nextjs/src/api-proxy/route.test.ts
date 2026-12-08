import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';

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


test('telemetry forwards only checked site origin and bounded UA for explicitly admitted POSTs', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async (_url: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 202 }));
  const paths = ['/cfg/analytics/collect/', '/cfg/monitor/ingest/'] as const;
  const handler = route({
    allow: [...allow, ...paths.map(path => ({ method: 'POST', path }))],
    publicOrigin: 'https://site.example',
    maxBody: 100,
  });
  const headers = { Origin: 'https://site.example', 'User-Agent': 'Chrome fixture',
    Cookie: 'private=1', Referer: 'https://site.example/private?secret=1',
    'X-Client-Key': 'forged', 'X-Forwarded-For': '192.0.2.9' };
  for (const path of paths) {
    for (const contentType of ['application/json', 'text/plain']) {
      const result = await handler.POST(request(path, { method: 'POST',
        headers: { ...headers, 'Content-Type': contentType }, body: '{}' }));
      assert.equal(result.status, 202);
      assert.equal(result.headers.get('cache-control'), 'private, no-store');
      const init = fetch.mock.calls.at(-1)!.arguments[1] as RequestInit;
      const sent = new Headers(init.headers);
      assert.equal(sent.get('origin'), 'https://site.example');
      assert.equal(sent.get('user-agent'), 'Chrome fixture');
      assert.equal(sent.get('content-type'), contentType);
      assert.notEqual(sent.get('x-client-key'), 'forged');
      const claims = JSON.parse(Buffer.from(sent.get('x-client-key')!.split('.')[0]!, 'base64url').toString());
      assert.equal(claims.origin, 'https://site.example');
      for (const name of ['referer', 'cookie', 'x-forwarded-for']) assert.equal(sent.has(name), false);
    }
  }
  const rejected = await handler.POST(new Request('https://other.example/api' + paths[0], {
    method: 'POST', headers: { Origin: 'https://other.example' }, body: '{}',
  }));
  assert.equal(rejected.status, 403);
  for (const path of ['/cfg/%61nalytics/collect/', '/cfg/analytics/collect/?site=other']) {
    assert.equal((await handler.POST(request(path, { method: 'POST', headers, body: '{}' }))).status, 404);
  }
  assert.equal(fetch.mock.callCount(), 4);
  const ordinary = await handler.POST(request('/cfg/items/', { method: 'POST', headers, body: '{}' }));
  assert.equal(ordinary.status, 202);
  const ordinaryHeaders = new Headers((fetch.mock.calls.at(-1)!.arguments[1] as RequestInit).headers);
  assert.equal(ordinaryHeaders.has('origin'), false);
  assert.equal(ordinaryHeaders.has('user-agent'), false);
  const longUa = await handler.POST(request(paths[0], { method: 'POST',
    headers: { ...headers, 'User-Agent': 'x'.repeat(1025) }, body: '{}' }));
  assert.equal(longUa.status, 202);
  assert.equal(new Headers((fetch.mock.calls.at(-1)!.arguments[1] as RequestInit).headers).get('user-agent'), '');
  assert.equal((await route({ publicOrigin: 'https://site.example' }).POST(request(paths[0], {
    method: 'POST', headers, body: '{}',
  }))).status, 404);
  for (const origin of ['https://site.example/', 'https://site.example/path', 'https://user@site.example', 'file:///tmp']) {
    assert.throws(() => route({ publicOrigin: origin }), /exact HTTP/);
  }
});

const streamAllow = [{ method: 'GET', path: '/cfg/chat/threads/{id}/stream/' }] as const;

function streamRoute(stream: { headerTimeoutMs?: number; idleTimeoutMs?: number }, extra = {}) {
  return route({ allow: streamAllow, stream, ...extra });
}

/** A fetch that answers with an SSE body like a real one: a chunk every `everyMs`, an optional stall, and an error when its signal aborts. */
function sseFetch(t: TestContext, chunks: number, everyMs: number, stall?: { index: number; ms: number }) {
  const encoder = new TextEncoder();
  return t.mock.method(globalThis, 'fetch', async (_url: RequestInfo | URL, init?: RequestInit) => {
    const signal = init!.signal!;
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        if (sent === chunks) return controller.close();
        const wait = stall && sent === stall.index ? stall.ms : everyMs;
        await new Promise<void>(resolve => {
          const timer = setTimeout(resolve, wait);
          signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
        });
        if (signal.aborted) return controller.error(signal.reason);
        controller.enqueue(encoder.encode(`data: ${sent}\n\n`));
        sent += 1;
      },
    });
    return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
  });
}

test('a stream instance lets a long answer through: no whole-exchange limit, each chunk resets the idle bound', async t => {
  sseFetch(t, 12, 20);
  // 12 x 20 ms = 240 ms, well past the JSON timeoutMs of 50 the instance also carries.
  const response = await streamRoute({ headerTimeoutMs: 50, idleTimeoutMs: 100 }).GET(request('/cfg/chat/threads/1/stream/'));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'text/event-stream');
  assert.equal(response.headers.get('x-accel-buffering'), 'no');
  assert.equal(response.headers.get('cache-control'), 'private, no-store, no-transform');
  const text = await response.text();
  assert.equal(text.split('\n\n').filter(Boolean).length, 12);
});

test('a stream that goes silent past the idle bound is cut, and the upstream is aborted', async t => {
  const fetch = sseFetch(t, 5, 5, { index: 2, ms: 300 });
  const response = await streamRoute({ headerTimeoutMs: 50, idleTimeoutMs: 60 }).GET(request('/cfg/chat/threads/1/stream/'));
  await assert.rejects(response.text());
  assert.equal((fetch.mock.calls[0]!.arguments[1] as RequestInit).signal!.aborted, true);
});

test('a stream bounds the wait for the upstream headers', async t => {
  t.mock.method(globalThis, 'fetch', (_url: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
    init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason));
  }));
  const response = await streamRoute({ headerTimeoutMs: 30, idleTimeoutMs: 1000 }).GET(request('/cfg/chat/threads/1/stream/'));
  assert.equal(response.status, 502);
});

test('the browser leaving aborts the upstream stream', async t => {
  const fetch = sseFetch(t, 100, 10);
  const leaving = new AbortController();
  const response = await streamRoute({ headerTimeoutMs: 50, idleTimeoutMs: 1000 })
    .GET(request('/cfg/chat/threads/1/stream/', { signal: leaving.signal }));
  const reader = response.body!.getReader();
  await reader.read();
  leaving.abort();
  await assert.rejects(async () => { for (;;) { const { done } = await reader.read(); if (done) break; } });
  assert.equal((fetch.mock.calls[0]!.arguments[1] as RequestInit).signal!.aborted, true);
});

test('a stream forwards last-event-id, and the configured site origin only on a checked request', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('data: x\n\n'));
  const handler = streamRoute({}, {
    allow: [...streamAllow, { method: 'POST', path: '/cfg/chat/threads/{id}/messages/' }],
    publicOrigin: 'https://site.example', maxBody: 100,
  });
  await (await handler.GET(request('/cfg/chat/threads/1/stream/', {
    headers: { 'Last-Event-ID': '42', Origin: 'https://evil.example' },
  }))).text();
  const read = new Headers((fetch.mock.calls[0]!.arguments[1] as RequestInit).headers);
  assert.equal(read.get('last-event-id'), '42');
  assert.equal(read.has('origin'), false);
  assert.equal((await handler.POST(request('/cfg/chat/threads/1/messages/', {
    method: 'POST', headers: { Origin: 'https://evil.example' }, body: '{}',
  }))).status, 403);
  await (await handler.POST(request('/cfg/chat/threads/1/messages/', {
    method: 'POST', headers: { Origin: 'https://site.example' }, body: '{}',
  }))).text();
  const sent = new Headers((fetch.mock.calls[1]!.arguments[1] as RequestInit).headers);
  assert.equal(sent.get('origin'), 'https://site.example');
  const plain = route({ allow: streamAllow });
  await (await plain.GET(request('/cfg/chat/threads/1/stream/', { headers: { 'Last-Event-ID': '42' } }))).text();
  const json = new Headers((fetch.mock.calls[2]!.arguments[1] as RequestInit).headers);
  assert.equal(json.has('last-event-id'), false);
  assert.equal(json.has('origin'), false);
});

test('stream bounds are checked', () => {
  for (const stream of [{ headerTimeoutMs: 0 }, { headerTimeoutMs: 60_001 }, { idleTimeoutMs: 600_001 }, { idleTimeoutMs: 1.5 }]) {
    assert.throws(() => streamRoute(stream), /stream bounds/);
  }
});

/** A real SSE server on loopback: `chunks` events `everyMs` apart, optionally a stall; it records when a client hangs up. */
async function sseServer(chunks: number, everyMs: number, stall?: { index: number; ms: number }) {
  const state = { closed: 0, served: 0 };
  const server = createServer((_req, res: ServerResponse) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    let sent = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const next = () => {
      if (sent === chunks) { state.served += 1; return res.end(); }
      const wait = stall && sent === stall.index ? stall.ms : everyMs;
      timer = setTimeout(() => { res.write(`data: ${sent}\n\n`); sent += 1; next(); }, wait);
    };
    res.on('close', () => { clearTimeout(timer); if (sent < chunks) state.closed += 1; });
    next();
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { origin, state, close: () => new Promise<void>(resolve => server.close(() => resolve())) };
}

const settle = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

test('over a real socket: a long stream passes, a silent one is cut, a cancelled body closes the upstream connection', async () => {
  const long = await sseServer(15, 20);
  try {
    const response = await streamRoute({ headerTimeoutMs: 200, idleTimeoutMs: 100 }, { internalOrigin: long.origin })
      .GET(request('/cfg/chat/threads/1/stream/'));
    assert.equal((await response.text()).split('\n\n').filter(Boolean).length, 15);
    assert.equal(long.state.served, 1);
  } finally {
    await long.close();
  }

  const silent = await sseServer(5, 10, { index: 2, ms: 2000 });
  try {
    const response = await streamRoute({ headerTimeoutMs: 200, idleTimeoutMs: 80 }, { internalOrigin: silent.origin })
      .GET(request('/cfg/chat/threads/1/stream/'));
    await assert.rejects(response.text());
    await settle(50);
    assert.equal(silent.state.closed, 1);
  } finally {
    await silent.close();
  }

  const left = await sseServer(200, 10);
  try {
    const response = await streamRoute({ headerTimeoutMs: 200, idleTimeoutMs: 1000 }, { internalOrigin: left.origin })
      .GET(request('/cfg/chat/threads/1/stream/'));
    const reader = response.body!.getReader();
    await reader.read();
    await reader.cancel();
    await settle(80);
    assert.equal(left.state.closed, 1);
  } finally {
    await left.close();
  }
});
