import { afterEach, describe, expect, it, vi } from 'vitest';

import { ChatHttpError } from '../../wire/transport';
import { closeGuestChat, fetchGuestAccess, readGuestAccess, reopenGuestChat } from '../../../chat/store/guest-access';
import { createVisitorStore } from './visitor';
import { signInOnRefusal } from './visitor-claim';

function memory(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

const store = createVisitorStore('ga', memory());
const BASE = { baseUrl: 'https://api.test', mount: '/cfg/chat', store };

afterEach(() => reopenGuestChat());

describe('fetchGuestAccess', () => {
  it('asks GET visitor/ with the tab token and reads a closed answer', async () => {
    store.setToken('tok');
    const call = vi.fn(async () => json(200, { open: false, reason: 'visitor_budget' }));
    await expect(fetchGuestAccess({ ...BASE, fetch: call as unknown as typeof fetch })).resolves.toEqual({ closed: true, reason: 'visitor_budget' });
    const [url, init] = call.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.test/cfg/chat/visitor/');
    expect(init.method).toBe('GET');
    expect((init.headers as Record<string, string>)['X-Visitor-Token']).toBe('tok');
    store.clear();
  });

  it('reads open on an open answer, a 404 (older server), a network failure or an odd body', async () => {
    const answers: Array<() => Promise<Response>> = [
      async () => json(200, { open: true, reason: null }),
      async () => json(404, { code: 'not_found' }),
      async () => {
        throw new TypeError('offline');
      },
      async () => new Response('not json', { status: 200 }),
    ];
    for (const answer of answers) {
      await expect(fetchGuestAccess({ ...BASE, fetch: vi.fn(answer) as unknown as typeof fetch })).resolves.toEqual({ closed: false, reason: null });
    }
  });

  it('honours trailingSlash=false', async () => {
    const call = vi.fn(async () => json(200, { open: true }));
    await fetchGuestAccess({ ...BASE, trailingSlash: false, fetch: call as unknown as typeof fetch });
    expect((call.mock.calls[0] as unknown as [string])[0]).toBe('https://api.test/cfg/chat/visitor');
  });
});

describe('guest access state', () => {
  it('closes and reopens', () => {
    closeGuestChat('ip');
    expect(readGuestAccess()).toEqual({ closed: true, reason: 'ip' });
    reopenGuestChat();
    expect(readGuestAccess()).toEqual({ closed: false, reason: null });
  });

  it('is closed by a sign_in_required refusal, not by other refusals', () => {
    const open = vi.fn();
    const handler = signInOnRefusal(open);
    handler(new ChatHttpError(429, 'rate_limited'));
    expect(readGuestAccess().closed).toBe(false);
    handler(new ChatHttpError(401, 'sign_in_required', undefined, { detail: 'visitor_budget' }));
    expect(readGuestAccess()).toEqual({ closed: true, reason: 'visitor_budget' });
    expect(open).toHaveBeenCalledTimes(1);
  });
});
