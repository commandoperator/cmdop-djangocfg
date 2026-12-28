// @vitest-environment jsdom
/**
 * Two projects on one localhost, in development. jsdom has one window, so the page of the other project is played by what it does to the cookies.
 * `other-ports.mjs` in the plan does the same with two servers and a real browser.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { resetRuntimeSlots } from './reset-runtime';

const ACCESS = 'cfg.auth.access_token';
const REFRESH = 'cfg.auth.refresh_token';
const b64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const jwt = (name: string, seconds = 3600) => `${b64url({ alg: 'none' })}.${b64url({ user_id: name, exp: Math.floor(Date.now() / 1000) + seconds })}.sig`;
const MINE = { access: jwt('me'), refresh: jwt('me', 7200) };
const THEIRS = { access: jwt('them'), refresh: jwt('them', 7200) };

const write = (name: string, value: string | null) => {
  document.cookie = `${name}=${value === null ? '' : encodeURIComponent(value)}; Path=/${value === null ? '; Max-Age=0' : ''}`;
};
const cookies = (pair: { access: string; refresh: string } | null) => {
  write(ACCESS, pair?.access ?? null);
  write(REFRESH, pair?.refresh ?? null);
};
const inCookies = (name: string) => document.cookie.split('; ').find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1) ?? null;
/** The page loads again: the module and the page's slots are new, the cookies and localStorage stay. */
async function page() {
  resetRuntimeSlots();
  delete (globalThis as Record<symbol, unknown>)[Symbol.for('djangocfg.api.local.told')];
  vi.resetModules();
  const { configureApi } = await import('../api-origin');
  const { auth } = await import('../auth');
  const { djangoFetch } = await import('../orval-mutator');
  configureApi({ apiUrl: 'http://localhost:8000' });
  return { auth, djangoFetch };
}
/** The API of this project: it knows its own tokens and refuses all others. */
const api = vi.fn(async (_url: string, init?: RequestInit) => {
  const known = [MINE.access, MINE.refresh].some((token) => new Headers(init?.headers).get('Authorization') === `Bearer ${token}` || String(init?.body ?? '').includes(token));
  return new Response(JSON.stringify(known ? { id: 1 } : { detail: 'no' }), { status: known ? 200 : 401, headers: { 'content-type': 'application/json' } });
});
let warned: ReturnType<typeof vi.spyOn>;
const said = () => warned.mock.calls.map((call: unknown[]) => String(call[0])).join('\n');

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubGlobal('fetch', api);
  for (const part of document.cookie.split('; ')) if (part) write(part.split('=')[0]!, null);
  localStorage.clear();
  warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
  warned.mockClear();
});

describe('the page that has just signed in', () => {
  it('stays signed in when another page deletes the cookies, puts them back and says what happened', async () => {
    const { auth } = await page();
    auth.setSession(MINE, { newSession: true });
    cookies(null);
    expect(auth.isAuthenticated()).toBe(true);
    await Promise.resolve();
    expect(inCookies(REFRESH)).not.toBeNull();
    expect(said()).toContain('deleted the session cookies');
    expect(said()).toContain('http://my-app.localhost');
    expect(said()).not.toContain(MINE.access);
  });

  it('does not fight with a page that deletes them again and again', async () => {
    const { auth } = await page();
    auth.setSession(MINE);
    for (let n = 0; n < 5; n += 1) {
      cookies(null);
      expect(auth.isAuthenticated()).toBe(true);
      await Promise.resolve();
    }
    expect(inCookies(REFRESH)).toBeNull();
    expect(warned).toHaveBeenCalledTimes(1);
  });

  it('is still signed in after a reload without cookies', async () => {
    (await page()).auth.setSession(MINE);
    cookies(null);
    expect((await page()).auth.getToken()).toBe(MINE.access);
  });

  it('goes on with its own session when another project signs in over it', async () => {
    const { auth, djangoFetch } = await page();
    auth.setSession(MINE);
    cookies(THEIRS);
    await djangoFetch('/cfg/accounts/profile/').catch(() => null);
    expect(auth.getToken()).toBe(MINE.access);
    expect(await djangoFetch('/cfg/accounts/profile/')).toEqual({ id: 1 });
    expect(decodeURIComponent(inCookies(REFRESH)!)).toBe(THEIRS.refresh);
    expect(said()).toContain('not from this project');
  });
});

describe('the page of the other project', () => {
  it('forgets a session that its API refuses and leaves the cookies to their owner, also after a reload', async () => {
    const { auth, djangoFetch } = await page();
    const ended = vi.fn();
    auth.onSessionExpired(ended);
    cookies(THEIRS);
    expect(auth.isAuthenticated()).toBe(true);
    await expect(djangoFetch('/cfg/accounts/profile/')).rejects.toBeTruthy();
    expect(auth.isAuthenticated()).toBe(false);
    expect(ended).toHaveBeenCalledTimes(1);
    expect(decodeURIComponent(inCookies(REFRESH)!)).toBe(THEIRS.refresh);
    expect((await page()).auth.isAuthenticated(), 'or it would go round between the sign-in page and the app').toBe(false);
  });
});

describe('what must stay as it is', () => {
  it('a sign-out here removes the cookies and leaves a note without a token', async () => {
    const { auth } = await page();
    auth.setSession(MINE);
    auth.clearSession();
    expect([inCookies(ACCESS), inCookies(REFRESH), auth.isAuthenticated()]).toEqual([null, null, false]);
    const note = decodeURIComponent(inCookies('cfg.local.session_ended')!);
    expect(JSON.parse(note).by).toBe(window.location.host);
    expect(note).not.toContain(MINE.refresh.slice(0, 20));
    expect((await page()).auth.isAuthenticated()).toBe(false);
  });

  it('a sign-out in another app that shares the session counts here', async () => {
    const { auth } = await page();
    auth.setSession(MINE);
    const mine = localStorage.getItem('cfg.local.session')!;
    auth.clearSession();
    const note = JSON.parse(decodeURIComponent(inCookies('cfg.local.session_ended')!));
    localStorage.setItem('cfg.local.session', mine); // the other port has a localStorage of its own
    write('cfg.local.session_ended', JSON.stringify({ ...note, by: 'localhost:3001', title: 'Admin' }));
    expect((await page()).auth.isAuthenticated()).toBe(false);
    expect(said()).toContain('ended by localhost:3001 ("Admin")');
  });

  it('an own session that the API ends goes from the cookies too', async () => {
    const { auth, djangoFetch } = await page();
    auth.setSession(THEIRS); // signed in here, and the server has ended it
    await expect(djangoFetch('/cfg/accounts/profile/')).rejects.toBeTruthy();
    expect([inCookies(REFRESH), auth.isAuthenticated()]).toEqual([null, false]);
  });

  it('a session of another app of this project is taken over and kept once the API accepts it', async () => {
    const { auth, djangoFetch } = await page();
    cookies(MINE);
    await djangoFetch('/cfg/accounts/profile/');
    cookies(null);
    expect(auth.isAuthenticated()).toBe(true);
  });

  it('nothing of this in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const { auth } = await page();
    auth.setSession(MINE);
    expect(localStorage.getItem('cfg.local.session')).toBeNull();
    cookies(null);
    expect(auth.isAuthenticated()).toBe(false);
    expect(warned).not.toHaveBeenCalled();
    auth.setSession(MINE);
    auth.clearSession();
    expect(document.cookie).not.toContain('cfg.local');
  });
});
