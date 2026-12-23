// @vitest-environment jsdom
import { act, cleanup, render, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { USER, json, resetPage } from '../../../smoke/harness';
import type { AccountsContextValue } from '../context/AccountsContext';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => '/catalog/car',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('../hooks/useCfgRouter', () => ({
  useCfgRouter: () => ({ push: vi.fn(), replace: vi.fn(), hardPush: vi.fn(), hardReplace: vi.fn() }),
}));
vi.mock('../utils/logger', () => ({
  authLogger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const tokenPair = (id: number, nonce: string) => {
  const jwt = (kind: string) => `${b64({ alg: 'none' })}.${b64({ user_id: id, cfg_session_id: id.toString(16).padStart(32, '0'), token_type: kind, jti: nonce, exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
  return { access: jwt('access'), refresh: jwt('refresh') };
};
const B = { ...USER, id: 8, email: 'bea@example.test', full_name: 'Bea' };

function deferred<T>() {
  let resolve: (value: T) => void = () => { throw new Error('Deferred promise is not initialized'); };
  let reject: (reason: unknown) => void = () => { throw new Error('Deferred promise is not initialized'); };
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

/** A real cookie replacement with no anonymous snapshot in between. */
function otherTab(tokens: { access: string; refresh: string }) {
  document.cookie = `cfg.auth.access_token=${encodeURIComponent(tokens.access)}; Path=/`;
  document.cookie = `cfg.auth.refresh_token=${encodeURIComponent(tokens.refresh)}; Path=/`;
  window.dispatchEvent(new StorageEvent('storage', { key: 'cfg.auth.session_signal', newValue: 'other-tab', storageArea: localStorage }));
}

async function boot(initial: { access: string; refresh: string } | null = tokenPair(7, 'a')) {
  const { auth } = await import('../../runtime/auth');
  const { configureApi } = await import('../../runtime/api-origin');
  const { AuthProvider, useAuth } = await import('../context/AuthContext');
  const { useAccountsContext } = await import('../context/AccountsContext');
  const cache = await import('../hooks/useProfileCache');
  configureApi({ apiUrl: 'https://api.example.test' });
  if (initial) auth.setSession(initial);
  const requests: (ReturnType<typeof deferred<Response>> & { authorization: string | null })[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (String(input).endsWith('/cfg/accounts/token/blacklist/')) return json({});
    if (!String(input).endsWith('/cfg/accounts/profile/')) throw new Error('Unexpected request: ' + String(input));
    const reply = deferred<Response>();
    requests.push({ ...reply, authorization: new Headers(init?.headers).get('Authorization') });
    // Intentionally ignore cancellation: an already delivered response must also be fenced.
    return reply.promise;
  });
  vi.stubGlobal('fetch', fetchMock);
  let current: { account: AccountsContextValue; auth: ReturnType<typeof useAuth> } | null = null;
  const renders: (number | null)[] = [];
  function Probe() {
    const account = useAccountsContext();
    const currentAuth = useAuth();
    current = { account, auth: currentAuth };
    renders.push(currentAuth.user?.id ?? null);
    return <span data-testid="owner">{currentAuth.user?.id ?? 'none'}</span>;
  }
  const view = render(<AuthProvider><Probe /></AuthProvider>);
  const read = () => {
    if (current === null) throw new Error('Probe has not rendered');
    return current;
  };
  const complete = async (index: number, user = USER) => {
    const request = requests[index];
    if (!request) throw new Error('Missing profile request ' + index);
    await act(async () => { request.resolve(json(user)); });
  };
  return { auth, cache, requests, fetchMock, view, read, renders, complete };
}

beforeEach(() => resetPage());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('profiles follow the session principal', () => {
  it('never creates a profile request or restores cached identity for a guest', async () => {
    const page = await boot(null);
    await act(async () => {});
    expect(page.requests).toHaveLength(0);
    expect(page.read().auth.user).toBeNull();
    expect(page.cache.getCachedProfile()).toBeNull();
  });

  it('hides A on the first account-B render and reads B with the current credential', async () => {
    const page = await boot();
    await waitFor(() => expect(page.requests).toHaveLength(1));
    await page.complete(0);
    await waitFor(() => expect(page.read().auth.user?.id).toBe(7));
    const start = page.renders.length;
    const next = tokenPair(8, 'b');
    await act(async () => otherTab(next));
    await waitFor(() => expect(page.requests).toHaveLength(2));
    expect(page.renders.slice(start)).not.toContain(7);
    expect(page.read().auth.user).toBeNull();
    expect(page.requests[1]?.authorization).toBe('Bearer ' + next.access);
    await page.complete(1, B);
    await waitFor(() => expect(page.read().auth.user?.id).toBe(8));
    expect(page.cache.getCachedProfile()?.id).toBe(8);
  });

  it('ignores a late A profile and its awaited result after B has loaded', async () => {
    const page = await boot();
    await waitFor(() => expect(page.requests).toHaveLength(1));
    const pendingA = page.read().account.refreshProfile();
    await act(async () => otherTab(tokenPair(8, 'b')));
    await waitFor(() => expect(page.requests).toHaveLength(2));
    await page.complete(1, B);
    await waitFor(() => expect(page.read().auth.user?.id).toBe(8));
    await page.complete(0);
    await expect(pendingA).resolves.toBeUndefined();
    expect(page.read().auth.user?.id).toBe(8);
    expect(page.read().account.profileError).toBeNull();
    expect(page.read().account.isLoadingProfile).toBe(false);
    expect(page.cache.getCachedProfile()?.id).toBe(8);
  });

  it('does not revive the first A read after A to B to A', async () => {
    const page = await boot();
    await waitFor(() => expect(page.requests).toHaveLength(1));
    const firstA = page.read().account.refreshProfile();
    const initialVersion = page.auth.getSnapshot().sessionVersion;
    await act(async () => otherTab(tokenPair(8, 'b')));
    await waitFor(() => expect(page.requests).toHaveLength(2));
    await act(async () => otherTab(tokenPair(7, 'a-again')));
    await waitFor(() => expect(page.requests).toHaveLength(3));
    const freshA = { ...USER, full_name: 'Fresh profile' };
    await page.complete(2, freshA);
    await waitFor(() => expect(page.read().auth.user?.full_name).toBe('Fresh profile'));
    await page.complete(1, B);
    await page.complete(0);
    await expect(firstA).resolves.toBeUndefined();
    expect(page.auth.getSnapshot().sessionVersion).toBeGreaterThan(initialVersion);
    expect(page.read().auth.user?.full_name).toBe('Fresh profile');
    expect(page.cache.getCachedProfile()?.full_name).toBe('Fresh profile');
  });

  it('revokes the refresh token with a request that outlives the page', async () => {
    const page = await boot();
    act(() => page.read().account.logout());
    const call = vi.mocked(fetch).mock.calls.find(([url]) => String(url).endsWith('/cfg/accounts/token/blacklist/'));
    expect(call?.[1]).toMatchObject({ method: 'POST', keepalive: true });
  });

  it('does not restore a profile or cache after logout during a read', async () => {
    const page = await boot();
    await waitFor(() => expect(page.requests).toHaveLength(1));
    const pending = page.read().account.refreshProfile();
    act(() => page.read().account.logout());
    await page.complete(0);
    await expect(pending).resolves.toBeUndefined();
    expect(page.auth.isAuthenticated()).toBe(false);
    expect(page.read().auth.user).toBeNull();
    expect(page.cache.getCachedProfile()).toBeNull();
    expect(localStorage.getItem('cfg.profile.cache')).toBeNull();
  });

  it('keeps the same profile and session version across known-principal token rotation', async () => {
    const page = await boot();
    await waitFor(() => expect(page.requests).toHaveLength(1));
    await page.complete(0);
    await waitFor(() => expect(page.read().auth.user?.id).toBe(7));
    const previous = page.read().auth.user;
    const version = page.auth.getSnapshot().sessionVersion;
    await act(async () => page.auth.setSession(tokenPair(7, 'refreshed')));
    expect(page.auth.getSnapshot().sessionVersion).toBe(version);
    expect(page.read().auth.user).toBe(previous);
    expect(page.requests).toHaveLength(1);
    expect(page.read().auth.isLoading).toBe(false);
  });

  it('does not render a previously cached role/profile on a new same-principal sign-in', async () => {
    const page = await boot();
    await waitFor(() => expect(page.requests).toHaveLength(1));
    await page.complete(0, { ...USER, is_staff: true });
    await waitFor(() => expect(page.read().auth.isAdminUser).toBe(true));
    const version = page.auth.getSnapshot().sessionVersion;
    await act(async () => page.auth.setSession(tokenPair(7, 'new-login'), { newSession: true }));
    expect(page.auth.getSnapshot().sessionVersion).toBe(version + 1);
    expect(page.read().auth.isAdminUser).toBe(false);
    expect(page.read().auth.user).toBeNull();
    expect(page.cache.getCachedProfile()).toBeNull();
    await waitFor(() => expect(page.requests).toHaveLength(2));
    await page.complete(1, { ...USER, is_staff: false });
    await waitFor(() => expect(page.read().auth.user?.id).toBe(7));
    expect(page.read().auth.isAdminUser).toBe(false);
  });

  it('admits a real same-principal password sign-in without remounting the auth provider', async () => {
    const page = await boot();
    await waitFor(() => expect(page.requests).toHaveLength(1));
    await page.complete(0, { ...USER, is_staff: true });
    await waitFor(() => expect(page.read().auth.isAdminUser).toBe(true));
    const version = page.auth.getSnapshot().sessionVersion;
    const next = tokenPair(7, 'password-admission');
    page.fetchMock.mockImplementationOnce(async (input) => {
      expect(String(input)).toMatch(/\/cfg\/accounts\/token\/$/);
      return json({ ...next, requires_2fa: false, session_id: null, user: USER });
    });
    let pending!: ReturnType<ReturnType<typeof page.read>['auth']['login']>;
    await act(async () => {
      pending = page.read().auth.login('ada@example.test', 'fixture-password', { skipRedirect: true });
    });
    await waitFor(() => expect(page.requests).toHaveLength(2));
    expect(page.auth.getSnapshot().sessionVersion).toBe(version + 1);
    expect(page.read().auth.isAdminUser).toBe(false);
    expect(page.requests[1]?.authorization).toBe('Bearer ' + next.access);
    await page.complete(1, { ...USER, is_staff: false });
    await act(async () => { await expect(pending).resolves.toMatchObject({ success: true }); });
    expect(page.read().auth.user?.id).toBe(7);
    expect(page.read().auth.isAdminUser).toBe(false);
  });

  it('keeps a fresh opaque-session profile only until that credential changes and never caches it', async () => {
    const page = await boot({ access: 'opaque-a', refresh: 'opaque-refresh-a' });
    await waitFor(() => expect(page.requests).toHaveLength(1));
    await page.complete(0);
    await waitFor(() => expect(page.read().auth.user?.id).toBe(7));
    expect(localStorage.getItem('cfg.profile.cache')).toBeNull();
    const start = page.renders.length;
    await act(async () => otherTab({ access: 'opaque-b', refresh: 'opaque-refresh-b' }));
    await waitFor(() => expect(page.requests).toHaveLength(2));
    expect(page.renders.slice(start)).not.toContain(7);
    await page.complete(1, B);
    await waitFor(() => expect(page.read().auth.user?.id).toBe(8));
    expect(localStorage.getItem('cfg.profile.cache')).toBeNull();
  });

  it('settles a new-account failure without showing the previous account', async () => {
    const page = await boot();
    await waitFor(() => expect(page.requests).toHaveLength(1));
    await page.complete(0);
    await waitFor(() => expect(page.read().auth.user?.id).toBe(7));
    await act(async () => otherTab(tokenPair(8, 'b')));
    await waitFor(() => expect(page.requests).toHaveLength(2));
    await act(async () => page.requests[1]?.reject(new TypeError('Offline')));
    await waitFor(() => expect(page.read().auth.isLoading).toBe(false));
    expect(page.read().auth.user).toBeNull();
    expect(page.read().account.profileError).toBeInstanceOf(Error);
    expect(page.auth.isAuthenticated()).toBe(true);
    expect(page.cache.getCachedProfile()).toBeNull();
  });

  it('does not expose a malformed fresh profile even when the token has no standard principal claim', async () => {
    const page = await boot({ access: 'opaque-a', refresh: 'opaque-refresh-a' });
    await waitFor(() => expect(page.requests).toHaveLength(1));
    await act(async () => page.requests[0]?.resolve(json({ id: 7 })));
    await waitFor(() => expect(page.read().auth.isLoading).toBe(false));
    expect(page.read().auth.user).toBeNull();
    expect(page.read().account.profileError?.name).toBe('ZodError');
    expect(page.cache.getCachedProfile()).toBeNull();
  });

  it('rejects a response with a different profile id from the known principal', async () => {
    const page = await boot();
    await waitFor(() => expect(page.requests).toHaveLength(1));
    await page.complete(0, B);
    await waitFor(() => expect(page.read().auth.isLoading).toBe(false));
    expect(page.read().auth.user).toBeNull();
    expect(page.read().account.profileError?.message).toBe('Profile does not belong to the current session');
    expect(page.cache.getCachedProfile()).toBeNull();
  });
});
