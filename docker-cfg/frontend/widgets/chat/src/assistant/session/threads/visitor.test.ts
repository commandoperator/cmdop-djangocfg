import { describe, expect, it, vi } from 'vitest';

import { ChatHttpError, ThreadNotFoundError } from '../../wire/transport';
import { claimVisitorThread, createVisitorChatTransport, createVisitorStore, ensureVisitorToken } from './visitor';
import { signInOnRefusal } from './visitor-claim';

function memory(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}

const BASE = { baseUrl: 'https://api.test', mount: '/cfg/chat' };

describe('visitor store', () => {
  it('keeps the token and the open thread per tab and forgets both on clear', () => {
    const backing = memory();
    const store = createVisitorStore('k', backing);
    store.setToken('t1');
    store.setThread('th1');
    expect([store.token(), store.thread()]).toEqual(['t1', 'th1']);
    store.clear();
    expect([store.token(), store.thread(), backing.data.size]).toEqual([null, null, 0]);
  });
});

describe('visitor token', () => {
  it('asks the server once and then reuses the kept token', async () => {
    const store = createVisitorStore('k', memory());
    const call = vi.fn<typeof globalThis.fetch>(async () => json(200, { token: 'signed', expires_in: 60 }));
    expect(await ensureVisitorToken({ ...BASE, store, fetch: call })).toBe('signed');
    expect(await ensureVisitorToken({ ...BASE, store, fetch: call })).toBe('signed');
    expect(call).toHaveBeenCalledTimes(1);
    expect(call.mock.calls[0]![0]).toBe('https://api.test/cfg/chat/visitor/');
    expect((call.mock.calls[0]![1] as RequestInit).credentials).toBe('include');
  });

  it('a refused token is a ChatHttpError with Retry-After', async () => {
    const store = createVisitorStore('k', memory());
    const call = vi.fn<typeof globalThis.fetch>(async () => json(429, { code: 'rate_limited' }, { 'retry-after': '3600' }));
    const refused = await ensureVisitorToken({ ...BASE, store, fetch: call }).catch((e) => e);
    expect(refused).toBeInstanceOf(ChatHttpError);
    expect([refused.code, refused.retryAfter]).toEqual(['rate_limited', 3600]);
  });
});

describe('visitor connection', () => {
  it('lists nothing, creates with the token header and remembers the open thread', async () => {
    const store = createVisitorStore('k', memory());
    store.setToken('signed');
    const call = vi.fn<typeof globalThis.fetch>(async () => json(201, { id: 'th1', kind: 'assistant', title: '', context: {}, created_at: 'x', updated_at: '2026-12-08T00:00:00Z' }));
    const { api } = createVisitorChatTransport({ ...BASE, store, fetch: call });
    expect(await api.list(new AbortController().signal)).toEqual([]);
    const created = await api.create();
    expect(created.id).toBe('th1');
    expect(store.thread()).toBe('th1');
    const init = call.mock.calls[0]![1] as RequestInit;
    expect((init.headers as Record<string, string>)['X-Visitor-Token']).toBe('signed');
    expect(init.credentials).toBe('omit');
  });

  it('a dictation before the first message takes a token first', async () => {
    const store = createVisitorStore('k', memory());
    const call = vi.fn<typeof globalThis.fetch>(async (url) => (String(url).endsWith('/visitor/') ? json(200, { token: 'signed' }) : json(200, { text: 'hi', language: 'en', sure: true })));
    const { transport } = createVisitorChatTransport({ ...BASE, store, fetch: call });
    expect(await transport.dictation!.write({ audio: new Blob(['x']), signal: new AbortController().signal })).toMatchObject({ ok: true, text: 'hi' });
    const [url, init] = call.mock.calls[1]!;
    expect(url).toBe('https://api.test/cfg/chat/dictation/');
    expect((init!.headers as Headers).get('x-visitor-token')).toBe('signed');
  });

  it('loads only the open thread; a 404 forgets it', async () => {
    const store = createVisitorStore('k', memory());
    store.setToken('signed');
    store.setThread('th1');
    const call = vi.fn<typeof globalThis.fetch>(async () => json(404, { code: 'not_found' }));
    const { api } = createVisitorChatTransport({ ...BASE, store, fetch: call });
    await expect(api.load('other', new AbortController().signal)).rejects.toBeInstanceOf(ThreadNotFoundError);
    expect(call).not.toHaveBeenCalled();
    await expect(api.load('th1', new AbortController().signal)).rejects.toBeInstanceOf(ThreadNotFoundError);
    expect(call.mock.calls[0]![0]).toBe('https://api.test/cfg/chat/threads/th1/?steps=1'); // the stored steps come only when asked for
    expect(store.thread()).toBeNull();
  });
});

describe('claim after sign-in', () => {
  it('sends the bearer and the visitor token together, once, and clears the visitor', async () => {
    const store = createVisitorStore('k', memory());
    store.setToken('signed');
    store.setThread('th1');
    const call = vi.fn<typeof globalThis.fetch>(async () => json(200, { id: 'th1' }));
    expect(await claimVisitorThread({ ...BASE, store, fetch: call, getToken: () => 'jwt' })).toBe('th1');
    const [url, init] = call.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.test/cfg/chat/threads/th1/claim/');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer jwt', 'X-Visitor-Token': 'signed' });
    expect([store.token(), store.thread()]).toEqual([null, null]);
  });

  it('a refused claim is null and still clears the visitor (a new chat, no error)', async () => {
    const store = createVisitorStore('k', memory());
    store.setToken('signed');
    store.setThread('th1');
    const call = vi.fn<typeof globalThis.fetch>(async () => json(404, { code: 'not_found' }));
    expect(await claimVisitorThread({ ...BASE, store, fetch: call, getToken: () => 'jwt' })).toBeNull();
    expect(store.token()).toBeNull();
  });

  it('waits for a renewed bearer; a renewal that fails keeps the visitor for the next load', async () => {
    const store = createVisitorStore('k', memory());
    store.setToken('signed');
    store.setThread('th1');
    const call = vi.fn<typeof globalThis.fetch>(async () => json(200, { id: 'th1' }));
    expect(await claimVisitorThread({ ...BASE, store, fetch: call, getToken: () => Promise.reject(new Error('offline')) })).toBeNull();
    expect(call).not.toHaveBeenCalled();
    expect(store.thread()).toBe('th1');
    expect(await claimVisitorThread({ ...BASE, store, fetch: call, getToken: async () => 'renewed' })).toBe('th1');
    expect((call.mock.calls[0]![1] as RequestInit).headers).toMatchObject({ Authorization: 'Bearer renewed' });
  });

  it('nothing to claim without a sign-in keeps the visitor', async () => {
    const store = createVisitorStore('k', memory());
    store.setToken('signed');
    store.setThread('th1');
    const call = vi.fn<typeof globalThis.fetch>();
    expect(await claimVisitorThread({ ...BASE, store, fetch: call, getToken: () => null })).toBeNull();
    expect(call).not.toHaveBeenCalled();
    expect(store.token()).toBe('signed');
  });
});

describe('sign in on refusal', () => {
  it('opens sign-in only for sign_in_required', () => {
    const open = vi.fn();
    const handler = signInOnRefusal(open, 'go');
    handler(new ChatHttpError(429, 'rate_limited'));
    handler(new ChatHttpError(401, 'sign_in_required'));
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith('go');
  });
});
