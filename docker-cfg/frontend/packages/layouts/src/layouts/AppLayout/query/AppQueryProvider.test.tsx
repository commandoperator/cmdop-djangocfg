// @vitest-environment jsdom
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { auth, configureApi, djangoFetch } from '@djangocfg/api';
import { describe, expect, it, vi } from 'vitest';

import { AppQueryProvider, QUERY_MAX_RETRIES, createAppQueryClient, shouldRetryQuery } from './AppQueryProvider';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function clientUnder(tree: (probe: React.ReactNode) => React.ReactNode): QueryClient {
  let seen: QueryClient | null = null;
  function Probe() {
    seen = useQueryClient();
    return null;
  }
  const root = createRoot(document.createElement('div'));
  act(() => root.render(<>{tree(<Probe />)}</>));
  act(() => root.unmount());
  if (seen === null) throw new Error('no QueryClient reached the probe');
  return seen;
}

describe('shouldRetryQuery', () => {
  it('never retries a 4xx, retries a 5xx and a network failure up to the limit', () => {
    expect(shouldRetryQuery(0, { statusCode: 404 })).toBe(false);
    expect(shouldRetryQuery(0, { status: 401 })).toBe(false);
    expect(shouldRetryQuery(0, { statusCode: 502 })).toBe(true);
    expect(shouldRetryQuery(0, Object.assign(new Error('offline'), { name: 'NetworkError' }))).toBe(true);
    expect(shouldRetryQuery(0, new TypeError('Failed to fetch'))).toBe(true);
    expect(shouldRetryQuery(QUERY_MAX_RETRIES, { statusCode: 503 })).toBe(false);
    expect(shouldRetryQuery(0, new Error('response failed validation'))).toBe(false);
  });

  it('is the default of the client BaseApp creates, with mutations not retried', () => {
    const defaults = createAppQueryClient().getDefaultOptions();
    expect(defaults.queries?.retry).toBe(shouldRetryQuery);
    expect(defaults.queries?.throwOnError).toBe(false);
    expect(defaults.mutations?.retry).toBe(false);
  });
});

describe('AppQueryProvider', () => {
  it('reuses a QueryClient provided above it instead of nesting a second cache', () => {
    const outer = new QueryClient();
    const seen = clientUnder((probe) => (
      <QueryClientProvider client={outer}>
        <AppQueryProvider>{probe}</AppQueryProvider>
      </QueryClientProvider>
    ));
    expect(seen).toBe(outer);
  });

  it("uses the app's own client as it is", () => {
    const own = new QueryClient();
    const seen = clientUnder((probe) => <AppQueryProvider queryClient={own}>{probe}</AppQueryProvider>);
    expect(seen).toBe(own);
    expect(seen.getDefaultOptions().queries?.retry).toBeUndefined();
  });

  it("creates one with django-cfg's defaults when there is none", () => {
    const seen = clientUnder((probe) => <AppQueryProvider>{probe}</AppQueryProvider>);
    expect(seen.getDefaultOptions().queries?.retry).toBe(shouldRetryQuery);
  });
});

describe('a session that ends while a public page loads', () => {
  const mount = () => {
    const root = createRoot(document.createElement('div'));
    act(() => root.render(<AppQueryProvider><i /></AppQueryProvider>));
    return () => act(() => root.unmount());
  };
  const aborted = new DOMException('Session changed while the request was in progress', 'AbortError');

  it('asks once more, as a guest, for what was sent with it', () => {
    const unmount = mount();
    auth.notifySessionExpired();
    expect(shouldRetryQuery(0, { statusCode: 401 })).toBe(true);
    expect(shouldRetryQuery(0, aborted)).toBe(true);
    expect(shouldRetryQuery(1, { statusCode: 401 })).toBe(false);
    expect(shouldRetryQuery(0, { statusCode: 403 })).toBe(false);
    unmount();
  });

  it('shows what a guest may see, whatever the old session answered', async () => {
    configureApi({ apiUrl: 'https://api.example.test' });
    const part = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '');
    const old = `${part({ alg: 'HS256' })}.${part({ user_id: '7', exp: Math.floor(Date.now() / 1000) + 3600 })}.s`;
    auth.setSession({ access: old, refresh: old }, { newSession: true });
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: { headers: Headers }) => {
      const guest = !url.includes('/token/refresh/') && !new Headers(init.headers).has('Authorization');
      return new Response(guest ? `{"at":"${url}"}` : '{"detail":"no"}', {
        status: guest ? 200 : 401, headers: { 'content-type': 'application/json' },
      });
    }));
    function Home({ id }: { id: number }) {
      const { data, error } = useQuery({ queryKey: [id], queryFn: () => djangoFetch<{ at: string }>(`/api/homes/${id}/`) });
      return <p>{error ? `error ${id}` : data ? `home ${id}` : 'loading'}</p>;
    }
    const box = document.createElement('div');
    const root = createRoot(box);
    await act(async () => root.render(<AppQueryProvider><Home id={1} /><Home id={2} /></AppQueryProvider>));
    await act(async () => { await vi.waitFor(() => expect(box.textContent).toBe('home 1home 2'), { timeout: 4000 }); });
    act(() => root.unmount());
    vi.unstubAllGlobals();
  });

  it('later a 401 is a 401 again', () => {
    vi.useFakeTimers();
    const unmount = mount();
    auth.notifySessionExpired();
    vi.advanceTimersByTime(20_000);
    expect(shouldRetryQuery(0, { statusCode: 401 })).toBe(false);
    unmount();
    vi.useRealTimers();
  });
});
