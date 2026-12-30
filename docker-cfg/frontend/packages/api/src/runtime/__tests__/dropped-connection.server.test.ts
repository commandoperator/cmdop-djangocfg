// @vitest-environment node
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { resetRuntimeSlots } from './reset-runtime';

/** A real server: `closes` requests lose their connection without an answer, as from a process that is just being stopped. */
let server: Server;
let closes = 0;
let seen: string[] = [];

beforeEach(async () => {
  resetRuntimeSlots();
  vi.resetModules();
  seen = [];
  closes = 0;
  server = createServer((request, response) => {
    seen.push(`${request.method} ${request.url}`);
    if (closes > 0) {
      closes -= 1;
      request.socket.destroy();
      return;
    }
    if (request.url === '/half/') {
      response.writeHead(200, { 'content-type': 'application/json', 'content-length': '100' });
      response.write('{"ok":');
      setTimeout(() => request.socket.destroy(), 20);
      return;
    }
    response.setHeader('content-type', 'application/json');
    response.statusCode = request.url === '/busy/' ? 503 : 200;
    response.end('{"ok":true}');
  });
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
});

afterEach(async () => {
  vi.unstubAllGlobals();
  server.closeAllConnections();
  await new Promise((resolve) => { server.close(resolve); });
});

async function load() {
  const { configureApi } = await import('../api-origin');
  const { djangoFetch } = await import('../orval-mutator');
  configureApi({ apiUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
  return djangoFetch;
}

it('asks a dropped read once more and gives the answer', async () => {
  const djangoFetch = await load();
  await djangoFetch('/warm/', { auth: 'none' }); // the connection is kept open from here on
  closes = 1;
  await expect(djangoFetch('/page/', { auth: 'none' })).resolves.toEqual({ ok: true });
  expect(seen).toEqual(['GET /warm/', 'GET /page/', 'GET /page/']);
});

it('gives up after the second time, with the error it always gave', async () => {
  const djangoFetch = await load();
  closes = 5;
  await expect(djangoFetch('/page/', { auth: 'none' })).rejects.toMatchObject({ name: 'NetworkError' });
  expect(seen).toHaveLength(2);
});

it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('never sends a write twice: %s', async (method) => {
  const djangoFetch = await load();
  closes = 1;
  await expect(djangoFetch('/order/', { method, auth: 'none' })).rejects.toMatchObject({ name: 'NetworkError' });
  expect(seen).toHaveLength(1);
});

it('leaves an answer with a status alone', async () => {
  const djangoFetch = await load();
  await expect(djangoFetch('/busy/', { auth: 'none' })).rejects.toMatchObject({ statusCode: 503 });
  expect(seen).toHaveLength(1);
});

it('does not ask again once an answer has begun', async () => {
  const djangoFetch = await load();
  await expect(djangoFetch('/half/', { auth: 'none' })).rejects.toMatchObject({ name: 'NetworkError' });
  expect(seen).toHaveLength(1);
});

it('stops when the caller stops', async () => {
  const djangoFetch = await load();
  const caller = new AbortController();
  const dropped = Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('read'), { code: 'ECONNRESET' }) });
  const signals: Array<AbortSignal | null | undefined> = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
    signals.push(init.signal);
    if (signals.length === 2) {
      caller.abort();
      init.signal?.throwIfAborted();
    }
    throw dropped;
  }));
  await expect(djangoFetch('/page/', { auth: 'none', signal: caller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  expect(signals).toHaveLength(2);
});

it('gives the second attempt a signal of its own, or React answers it from memory with the same failure', async () => {
  const djangoFetch = await load();
  const dropped = Object.assign(new TypeError('fetch failed'), { cause: { code: 'UND_ERR_SOCKET' } });
  const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
    .mockRejectedValueOnce(dropped)
    .mockResolvedValueOnce(new Response('{}', { headers: { 'content-type': 'application/json' } }));
  vi.stubGlobal('fetch', fetchMock);
  await djangoFetch('/page/', { auth: 'none' });
  expect(fetchMock.mock.calls.map(([, init]) => init.signal instanceof AbortSignal)).toEqual([false, true]);
});
