// @vitest-environment jsdom
/** "Sign out everywhere else": this page goes on with a new pair, and nobody presents the old one meanwhile. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { resetRuntimeSlots } from './reset-runtime';

const API = 'https://api.example.test';
const OTHERS = `${API}/cfg/accounts/token/sign-out-others/`;
const REFRESH = `${API}/cfg/accounts/token/refresh/`;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

async function load(answer: (url: string, body: { refresh: string }) => Promise<Response>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => answer(String(input), JSON.parse(String(init?.body))));
  vi.stubGlobal('fetch', fetchMock);
  const origin = await import('../api-origin');
  const { auth } = await import('../auth');
  origin.configureApi({ apiUrl: API });
  auth.setSession({ access: 'access-1', refresh: 'refresh-1' });
  const expired = vi.fn();
  auth.onSessionExpired(expired);
  return { auth, expired, calls: () => fetchMock.mock.calls.map(([url, init]) => [String(url), JSON.parse(String(init?.body)).refresh]) };
}

beforeEach(() => {
  vi.unstubAllGlobals();
  resetRuntimeSlots();
  for (const cookie of document.cookie.split(';')) {
    const name = cookie.split('=')[0]?.trim();
    if (name) document.cookie = `${name}=; Max-Age=0; Path=/`;
  }
  vi.resetModules();
});

describe('auth.signOutOthers', () => {
  it('takes the new pair, and a renewal asked for meanwhile waits for it', async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const { auth, expired, calls } = await load(async () => { await gate; return json({ access: 'access-2', refresh: 'refresh-2' }); });

    const done = auth.signOutOthers();
    await Promise.resolve();
    const renewal = auth.refreshNow(); // a socket that was closed, a request that met 401
    release();
    await done;

    expect(await renewal).toBe('access-2');
    expect(calls()).toEqual([[OTHERS, 'refresh-1']]);
    expect([auth.getToken(), auth.getRefreshToken()]).toEqual(['access-2', 'refresh-2']);
    expect(expired).not.toHaveBeenCalled();
  });

  it('waits for a renewal that is already on its way, then sends its new token', async () => {
    const { auth, calls } = await load(async (url) =>
      (url === REFRESH ? json({ access: 'access-2', refresh: 'refresh-2' }) : json({ access: 'access-3', refresh: 'refresh-3' })));
    const renewal = auth.refreshNow();
    await auth.signOutOthers();
    await renewal;
    expect(calls()).toEqual([[REFRESH, 'refresh-1'], [OTHERS, 'refresh-2']]);
    expect(auth.getRefreshToken()).toBe('refresh-3');
  });

  it('never overlaps with renewals that keep starting', async () => {
    let open = 0;
    let most = 0;
    let round = 1;
    const { auth, calls } = await load(async () => {
      most = Math.max(most, ++open);
      await new Promise((resolve) => setTimeout(resolve, 1));
      open--; round++;
      return json({ access: `access-${round}`, refresh: `refresh-${round}` });
    });
    const first = auth.refreshNow().then(() => auth.refreshNow());
    const done = auth.signOutOthers();
    await Promise.all([first, done]);
    expect(most).toBe(1);
    expect(calls().filter(([url]) => url === OTHERS)).toHaveLength(1);
    expect(new Set(calls().map(([, refresh]) => refresh)).size).toBe(calls().length); // no token was presented twice
  });

  it.each([404, 500, 503])('a %d keeps the session and says so', async (status) => {
    const { auth, expired } = await load(async () => json({ detail: 'no' }, status));
    await expect(auth.signOutOthers()).rejects.toMatchObject({ statusCode: status });
    expect(auth.getRefreshToken()).toBe('refresh-1');
    expect(expired).not.toHaveBeenCalled();
  });

  it('a refused token ends this session, as a renewal would', async () => {
    const { auth, expired } = await load(async () => json({ detail: 'Token is blacklisted' }, 401));
    await expect(auth.signOutOthers()).rejects.toMatchObject({ statusCode: 401 });
    expect(auth.getRefreshToken()).toBeNull();
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it('never claims success when the session changed before the call was sent', async () => {
    const { auth } = await load(async () => { auth.setSession({ access: 'other', refresh: 'other-refresh' }, { newSession: true }); return json({ detail: 'x' }, 500); });
    await expect(auth.signOutOthers()).rejects.toBeDefined();
    expect(auth.getRefreshToken()).toBe('other-refresh');
  });

  it('refuses without a session', async () => {
    const { auth, calls } = await load(async () => json({}));
    auth.clearSession();
    await expect(auth.signOutOthers()).rejects.toThrow('no session');
    expect(calls()).toEqual([]);
  });
});
