// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DjangoRequestInit } from '../orval-mutator';
import { resetRuntimeSlots } from './reset-runtime';

const API = 'https://api.example.test';
const PROFILE = '/cfg/accounts/profile/';
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const pair = (id: number, nonce: string, accessLife = 300) => {
  const token = (kind: string, life: number) => `${b64({ alg: 'none' })}.${b64({ user_id: id, token_type: kind, jti: nonce, exp: Math.floor(Date.now() / 1000) + life })}.sig`;
  return { access: token('access', accessLife), refresh: token('refresh', 3600) };
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function deferred<T>() {
  let resolve: (value: T) => void = () => { throw new Error('Deferred promise is not initialized'); };
  let reject: (reason: unknown) => void = () => { throw new Error('Deferred promise is not initialized'); };
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

async function load() {
  const { configureApi } = await import('../api-origin');
  const { auth } = await import('../auth');
  const { djangoFetch } = await import('../orval-mutator');
  const { APIError } = await import('../errors');
  configureApi({ apiUrl: API });
  return { auth, djangoFetch, APIError };
}

beforeEach(() => {
  vi.unstubAllGlobals();
  resetRuntimeSlots();
  for (const cookie of document.cookie.split(';')) {
    const name = cookie.split('=')[0]?.trim();
    if (name) document.cookie = `${name}=; Max-Age=0; Path=/`;
  }
  localStorage.clear();
  vi.resetModules();
});

describe('private requests belong to the admitted session', () => {
  it.each(['success', 'rejection'] as const)('never sends A payload as B after a pending preflight refresh: %s', async (outcome) => {
    const { auth, djangoFetch, APIError } = await load();
    const pending = deferred<ReturnType<typeof pair>>();
    auth.setSession(pair(7, 'a', -60));
    auth.setRefreshHandler(() => pending.promise);
    const fetchMock = vi.fn(async () => json({ id: 8 }));
    vi.stubGlobal('fetch', fetchMock);
    const result = djangoFetch(PROFILE, { method: 'PATCH', body: JSON.stringify({ full_name: 'A only' }) })
      .catch((error: unknown) => error);
    const b = pair(8, 'b');
    auth.setSession(b);
    if (outcome === 'success') pending.resolve(pair(7, 'a-refreshed'));
    else pending.reject(new APIError(401, { detail: 'Expired' }, API + '/cfg/accounts/token/refresh/'));

    expect(await result).toMatchObject({ name: 'AbortError' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(auth.getSnapshot()).toMatchObject({ principalId: '8', accessToken: b.access });
  });

  it('continues a same-principal preflight refresh and sends the original payload once', async () => {
    const { auth, djangoFetch } = await load();
    auth.setSession(pair(7, 'a', -60));
    const version = auth.getSnapshot().sessionVersion;
    const refreshed = pair(7, 'rotated');
    auth.setRefreshHandler(async () => refreshed);
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => json({ id: 7 }));
    vi.stubGlobal('fetch', fetchMock);
    const body = JSON.stringify({ full_name: 'Updated A' });

    await expect(djangoFetch(PROFILE, { method: 'PATCH', body })).resolves.toEqual({ id: 7 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(body);
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('Authorization')).toBe('Bearer ' + refreshed.access);
    expect(auth.getSnapshot().sessionVersion).toBe(version);
  });

  it.each([true, false])('does not refresh or expire B for a late A 401 (B refresh token: %s)', async (withRefresh) => {
    const { auth, djangoFetch } = await load();
    auth.setSession(pair(7, 'a'));
    const pending = deferred<Response>();
    const fetchMock = vi.fn(() => pending.promise);
    vi.stubGlobal('fetch', fetchMock);
    const refresh = vi.fn(async () => pair(8, 'unused'));
    const expired = vi.fn();
    const unauthorized = vi.fn();
    auth.setRefreshHandler(refresh);
    auth.onSessionExpired(expired);
    auth.onUnauthorized(unauthorized);
    const result = djangoFetch(PROFILE, { method: 'PATCH', body: '{"full_name":"A only"}' })
      .catch((error: unknown) => error);
    const b = pair(8, 'b');
    auth.setSession({ access: b.access, refresh: withRefresh ? b.refresh : null });
    pending.resolve(json({ detail: 'Expired A' }, 401));

    expect(await result).toMatchObject({ name: 'AbortError' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
    expect(expired).not.toHaveBeenCalled();
    expect(unauthorized).not.toHaveBeenCalled();
    expect(auth.getToken()).toBe(b.access);
  });

  it('never retries an A mutation as B after the A 401 refresh has started', async () => {
    const { auth, djangoFetch } = await load();
    auth.setSession(pair(7, 'a'));
    const pending = deferred<ReturnType<typeof pair>>();
    const started = deferred<void>();
    auth.setRefreshHandler(() => { started.resolve(); return pending.promise; });
    const fetchMock = vi.fn(async () => json({ detail: 'Expired A' }, 401));
    vi.stubGlobal('fetch', fetchMock);
    const result = djangoFetch(PROFILE, { method: 'PATCH', body: '{"full_name":"A only"}' })
      .catch((error: unknown) => error);
    await started.promise;
    const b = pair(8, 'b');
    auth.setSession(b);
    pending.resolve(pair(7, 'a-refreshed'));

    expect(await result).toMatchObject({ name: 'AbortError' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(auth.getToken()).toBe(b.access);
  });

  it('does not expire B for a late 401 from an already dispatched A retry', async () => {
    const { auth, djangoFetch } = await load();
    auth.setSession(pair(7, 'a'));
    auth.setRefreshHandler(async () => pair(7, 'a-refreshed'));
    const retried = deferred<void>();
    const pending = deferred<Response>();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json({ detail: 'Expired A' }, 401))
      .mockImplementationOnce(() => { retried.resolve(); return pending.promise; });
    vi.stubGlobal('fetch', fetchMock);
    const expired = vi.fn();
    auth.onSessionExpired(expired);
    const result = djangoFetch(PROFILE).catch((error: unknown) => error);
    await retried.promise;
    const b = pair(8, 'b');
    auth.setSession({ access: b.access, refresh: null });
    pending.resolve(json({ detail: 'Still refused A' }, 401));

    expect(await result).toMatchObject({ name: 'AbortError' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(expired).not.toHaveBeenCalled();
    expect(auth.getToken()).toBe(b.access);
  });

  it('discards a successful A response that arrives under B', async () => {
    const { auth, djangoFetch } = await load();
    auth.setSession(pair(7, 'a'));
    const pending = deferred<Response>();
    vi.stubGlobal('fetch', vi.fn(() => pending.promise));
    const result = djangoFetch(PROFILE).catch((error: unknown) => error);
    auth.setSession(pair(8, 'b'));
    pending.resolve(json({ id: 7 }));

    expect(await result).toMatchObject({ name: 'AbortError' });
  });

  it.each([200, 401])('fences late same-principal old-session response %s after explicit admission', async (status) => {
    const { auth, djangoFetch } = await load();
    auth.setSession(pair(7, 'first'));
    const pending = deferred<Response>();
    const fetchMock = vi.fn(() => pending.promise);
    vi.stubGlobal('fetch', fetchMock);
    const expired = vi.fn();
    const refresh = vi.fn(async () => pair(7, 'unexpected-refresh'));
    auth.onSessionExpired(expired);
    auth.setRefreshHandler(refresh);
    const old = djangoFetch(PROFILE, { method: 'PATCH', body: '{"full_name":"Old session"}' })
      .catch((error: unknown) => error);
    const admitted = pair(7, 'new-login');
    auth.setSession(admitted, { newSession: true });
    pending.resolve(json(status === 200 ? { id: 7 } : { detail: 'Old session refused' }, status));
    expect(await old).toMatchObject({ name: 'AbortError' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
    expect(expired).not.toHaveBeenCalled();
    expect(auth.getToken()).toBe(admitted.access);
  });

  it('gives B its own refresh while the old A refresh is still pending', async () => {
    const { auth, djangoFetch, APIError } = await load();
    const a = pair(7, 'a', -60);
    const b = pair(8, 'b', -60);
    const freshB = pair(8, 'b-refreshed');
    const pendingA = deferred<ReturnType<typeof pair>>();
    const refresh = vi.fn((token: string) => {
      if (token === a.refresh) return pendingA.promise;
      if (token === b.refresh) return Promise.resolve(freshB);
      throw new Error('Unexpected refresh credential');
    });
    auth.setRefreshHandler(refresh);
    auth.setSession(a);
    const old = auth.refreshNow().catch((error: unknown) => error);
    auth.setSession(b);
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => json({ id: 8 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(djangoFetch(PROFILE)).resolves.toEqual({ id: 8 });
    expect(refresh.mock.calls.map(([token]) => token)).toEqual([a.refresh, b.refresh]);
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('Authorization')).toBe('Bearer ' + freshB.access);
    pendingA.reject(new APIError(401, { detail: 'Expired A' }, API + '/cfg/accounts/token/refresh/'));
    expect(await old).toMatchObject({ statusCode: 401 });
    expect(auth.getSnapshot()).toMatchObject({ principalId: '8', accessToken: freshB.access });
  });

  it.each<DjangoRequestInit>([{ auth: 'none' }, { skipAuthRefresh: true }])('keeps neutral operations independent of a concurrent sign-in: %j', async (options) => {
    const { auth, djangoFetch, APIError } = await load();
    const pending = deferred<Response>();
    vi.stubGlobal('fetch', vi.fn(() => pending.promise));
    const result = djangoFetch('/cfg/accounts/otp/verify/', options).catch((error: unknown) => error);
    const b = pair(8, 'b');
    auth.setSession(b);
    pending.resolve(json({ detail: 'Credential refused' }, 401));

    expect(await result).toBeInstanceOf(APIError);
    expect(auth.getToken()).toBe(b.access);
  });
});
