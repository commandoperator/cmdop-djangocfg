import assert from 'node:assert/strict';
import { test } from 'vitest';

import { parseSSE } from './parse-sse';
import { createTransport, type Frame } from './index';

const sse = (body: string) => new Response(new TextEncoder().encode(body), { status: 200, headers: { 'content-type': 'text/event-stream' } });
const stream = (body: string) => new Response(body).body as ReadableStream<Uint8Array>;

test('parseSSE reports each block id before its payload; a block without data still moves the id', async () => {
  const seen: string[] = [];
  const out: unknown[] = [];
  for await (const payload of parseSSE(stream('id: 3\ndata: {"a":1}\n\nid:4\n\n: ping\n\ndata: {"b":2}\nid: 7'), { idleMs: 1000, onId: (id) => seen.push(`id ${id}`) })) {
    seen.push(`payload ${JSON.stringify(payload)}`);
    out.push(payload);
  }
  assert.deepEqual(seen, ['id 3', 'payload {"a":1}', 'id 4', 'id 7', 'payload {"b":2}']);
  assert.equal(out.length, 2);
});

test('open reports whole, non-negative ids only', async () => {
  const ids: number[] = [];
  const t = createTransport({ baseUrl: 'http://x', streamFetch: (async () => sse('id: 5\ndata: {"type":"done"}\n\nid: x\ndata: {}\n\nid: -1\ndata: {}\n\n')) as typeof fetch });
  for await (const _ of t.open({ text: 'q', clientId: 'c', signal: new AbortController().signal, onEventId: (id) => ids.push(id) })) void _;
  assert.deepEqual(ids, [5]);
});

test('attach follows the answer with GET, after and text_offset in the query and Last-Event-ID; frames carry their ids', async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const t = createTransport({
    baseUrl: 'http://api.test', getToken: () => 'tok',
    attachUrl: ({ threadId, messageId }) => `/apix/assistant/threads/${threadId}/messages/${messageId}/stream/`,
    streamFetch: (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return sse('data: {"type":"run","thread_id":"t","message_id":"m","resume":true}\n\nid: 9\ndata: {"type":"done"}\n\n');
    }) as unknown as typeof fetch,
  });
  const ids: number[] = [];
  const frames: Frame[] = [];
  for await (const frame of t.attach!({ threadId: 't', messageId: 'm', after: 4, textOffset: 12, signal: new AbortController().signal, onEventId: (id) => ids.push(id) })) frames.push(frame);
  assert.equal(calls[0]!.url, 'http://api.test/apix/assistant/threads/t/messages/m/stream/?after=4&text_offset=12');
  assert.equal(calls[0]!.init.method, 'GET');
  const headers = new Headers(calls[0]!.init.headers);
  assert.equal(headers.get('Last-Event-ID'), '4');
  assert.equal(headers.get('Authorization'), 'Bearer tok');
  assert.equal(headers.get('content-type'), null);
  assert.deepEqual(frames.map((f) => f.type), ['run', 'done']);
  assert.deepEqual(ids, [9]);
});

test('attach keeps an absolute URL as given and refuses like open (404 is not_found)', async () => {
  let url = '';
  const t = createTransport({
    baseUrl: 'http://api.test', attachUrl: () => 'https://other.test/s/',
    streamFetch: (async (u: string) => { url = u; return new Response('{}', { status: 404 }); }) as unknown as typeof fetch,
  });
  await assert.rejects(async () => { for await (const _ of t.attach!({ threadId: 't', messageId: 'm', after: 0, textOffset: 0, signal: new AbortController().signal })) void _; }, { code: 'not_found' });
  assert.equal(url, 'https://other.test/s/?after=0&text_offset=0');
});

test('cancel posts once with the auth headers and keepalive, and never throws', async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const ok = createTransport({
    baseUrl: 'http://api.test', getToken: () => 'tok', cancelUrl: ({ threadId, messageId }) => `/c/${threadId}/${messageId}/`,
    streamFetch: (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response('{"status":"cancelling"}', { status: 202 }); }) as unknown as typeof fetch,
  });
  await ok.cancel!({ threadId: 't', messageId: 'm' });
  assert.equal(calls[0]!.url, 'http://api.test/c/t/m/');
  assert.equal(calls[0]!.init.method, 'POST');
  assert.equal(calls[0]!.init.keepalive, true);
  assert.equal(new Headers(calls[0]!.init.headers).get('Authorization'), 'Bearer tok');
  const offline = createTransport({ baseUrl: 'http://api.test', cancelUrl: () => '/c/', streamFetch: (async () => { throw new TypeError('offline'); }) as typeof fetch });
  await offline.cancel!({ threadId: 't', messageId: 'm' });
});

test('without attachUrl and cancelUrl the transport offers neither', () => {
  const t = createTransport({ baseUrl: 'http://x' });
  assert.equal(t.attach, undefined);
  assert.equal(t.cancel, undefined);
});
