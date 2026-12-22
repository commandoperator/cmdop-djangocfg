// Runs in Node, like a server component. Next puts every request header into the key of a cached fetch, so a header that
// changes per call means the cache never hits.
import { IncrementalCache } from 'next/dist/server/lib/incremental-cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { resetRuntimeSlots } from './reset-runtime';

/** Next's own key for a recorded fetch call. */
const nextKey = ([url, init]: [string, RequestInit]): Promise<string> =>
  IncrementalCache.prototype.generateCacheKey.call({ fetchCacheKeyPrefix: '' }, url, { ...init });

describe('generated calls in the Next fetch cache', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    resetRuntimeSlots();
    vi.resetModules();
  });

  it('gives the same call the same key at another moment, and another call another key', async () => {
    const calls: Array<[string, RequestInit]> = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    });
    vi.useFakeTimers({ toFake: ['Date'] });
    const { configureApi } = await import('../api-origin');
    const { djangoFetch } = await import('../orval-mutator');
    configureApi({ apiUrl: 'https://api.example.test' });
    const init = { method: 'GET', next: { revalidate: 60 } } as RequestInit;

    vi.setSystemTime(new Date('2026-01-02T03:04:05.000Z'));
    await djangoFetch('/catalog/', init);
    vi.setSystemTime(new Date('2026-01-02T03:04:06.000Z'));
    await djangoFetch('/catalog/', init);
    await djangoFetch('/catalog/?page=2', init);

    expect(calls[0]![1]).toMatchObject({ next: { revalidate: 60 } });
    const [first, second, other] = await Promise.all(calls.map(nextKey));
    expect(second).toBe(first);
    expect(other).not.toBe(first);
    expect(new Headers(calls[0]![1].headers).has('X-Client-Time')).toBe(false);
  });
});
