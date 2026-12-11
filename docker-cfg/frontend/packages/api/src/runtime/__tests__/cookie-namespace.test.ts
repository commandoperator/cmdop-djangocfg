// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://rc.example.test/"}
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetPage, json, USER } from '../../../smoke/harness';

const isolated = { mode: 'isolated', namespace: 'release_candidate' } as const;
const legacyKeys = ['cfg.auth.access_token', 'cfg.auth.refresh_token'] as const;
const ownKeys = ['__Host-cfg.auth.isolated.release_candidate.access_token', '__Host-cfg.auth.isolated.release_candidate.refresh_token'] as const;
const write = (name: string, value: string) => { document.cookie = `${name}=${encodeURIComponent(value)}; Secure; Path=/`; };
const seedLegacy = () => {
  for (const [i, key] of legacyKeys.entries()) {
    write(key, `legacy-${i}`);
    localStorage.setItem(key, `legacy-local-${i}`);
  }
};
const legacyUnchanged = () => {
  for (const [i, key] of legacyKeys.entries()) {
    expect(document.cookie).toContain(`${key}=legacy-${i}`);
    expect(localStorage.getItem(key)).toBe(`legacy-local-${i}`);
  }
};
async function runtime() {
  const api = await import('../index');
  api.configureApi({ apiUrl: 'https://api.example.test' });
  return api;
}
beforeEach(resetPage);
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('isolated session cookies', () => {
  it('selects before the first state read and never adopts or refreshes legacy-only tokens', async () => {
    seedLegacy();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { auth, configureAuthCookies } = await runtime();
    configureAuthCookies(isolated);
    expect(Reflect.get(globalThis, Symbol.for('djangocfg.api.auth'))).toBeUndefined();
    expect(auth.getSnapshot()).toMatchObject({ status: 'anonymous', accessToken: null, principalId: null });
    expect(auth.clientHeaders().Authorization).toBeUndefined();
    expect(auth.needsRefresh()).toBe(false);
    await expect(auth.refreshNow()).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    legacyUnchanged();
  });

  it('fixes the policy on first credentialed dispatch even without initializing identity state', async () => {
    const { auth, configureAuthCookies } = await runtime();
    expect(auth.getRequestCredentials('include')).toBe('include');
    expect(Reflect.get(globalThis, Symbol.for('djangocfg.api.auth'))).toBeUndefined();
    expect(() => configureAuthCookies(isolated)).toThrow('already fixed');
  });

  it('writes, rotates and removes only the selected token pair through every store setter', async () => {
    seedLegacy();
    const { auth, configureAuthCookies } = await runtime();
    configureAuthCookies(isolated);
    auth.setSession({ access: 'own-access', refresh: 'own-refresh' });
    auth.setToken('own-rotated-access');
    auth.setRefreshToken('own-rotated-refresh');
    expect(auth.getToken()).toBe('own-rotated-access');
    expect(auth.getRefreshToken()).toBe('own-rotated-refresh');
    expect(document.cookie).toContain(ownKeys[0] + '=own-rotated-access');
    expect(auth.getCookieDomain()).toBeNull();
    expect(() => auth.setCookieDomain('example.test')).toThrow('host-only');
    expect(() => auth.setCookieDomain('auto')).toThrow('host-only');
    auth.setCookieDomain(false);
    auth.clearTokens();
    for (const key of ownKeys) expect(document.cookie).not.toContain(key + '=');
    legacyUnchanged();
  });

  it('keeps namespaces independent across fresh pages on the same origin', async () => {
    seedLegacy();
    const first = await runtime();
    first.configureAuthCookies(isolated);
    first.auth.setSession({ access: 'one', refresh: 'one-refresh' });
    // A new page has a new runtime slot but the same origin cookie jar.
    const { resetRuntimeSlots } = await import('./reset-runtime');
    resetRuntimeSlots();
    vi.resetModules();
    const next = await runtime();
    next.configureAuthCookies({ mode: 'isolated', namespace: 'another_candidate' });
    expect(next.auth.isAuthenticated()).toBe(false);
    next.auth.setSession({ access: 'two', refresh: 'two-refresh' });
    next.auth.clearSession();
    expect(document.cookie).toContain(ownKeys[0] + '=one');
    expect(document.cookie).toContain(ownKeys[1] + '=one-refresh');
    legacyUnchanged();
  });

  it('omits ambient cookies for generated calls, refresh and retry despite a caller include override', async () => {
    seedLegacy();
    const { auth, configureAuthCookies } = await runtime();
    configureAuthCookies(isolated);
    auth.setSession({ access: 'first', refresh: 'first-refresh' });
    const replies = [json({ detail: 'expired' }, 401), json({ access: 'second', refresh: 'second-refresh' }), json(USER)];
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => {
      const reply = replies.shift();
      if (!reply) throw new Error('Unexpected request');
      return reply;
    });
    vi.stubGlobal('fetch', fetchMock);
    const { cfgAccountsProfileRetrieve } = await import('../../_api/endpoints');
    await expect(cfgAccountsProfileRetrieve({ credentials: 'include' })).resolves.toEqual(USER);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls.map(([, init]) => init?.credentials)).toEqual(['omit', 'omit', 'omit']);
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toEqual({ refresh: 'first-refresh' });
    expect(new Headers(fetchMock.mock.calls[2]?.[1]?.headers).get('Authorization')).toBe('Bearer second');
    legacyUnchanged();
  });

  it('keeps the isolated credential policy on explicit-header requests', async () => {
    const { configureAuthCookies, djangoFetch } = await runtime();
    configureAuthCookies(isolated);
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => json({}));
    vi.stubGlobal('fetch', fetchMock);
    await djangoFetch('/fixture', { headerPolicy: 'explicit', credentials: 'include' });
    expect(fetchMock.mock.calls[0]?.[1]?.credentials).toBe('omit');
  });

  it('leaves a legacy-only session anonymous when an explicit generated operation gets a 401', async () => {
    seedLegacy();
    const { auth, configureAuthCookies, djangoFetch } = await runtime();
    configureAuthCookies(isolated);
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => json({}, 401));
    vi.stubGlobal('fetch', fetchMock);
    await expect(djangoFetch('/protected', { credentials: 'include' })).rejects.toMatchObject({ statusCode: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).has('Authorization')).toBe(false);
    expect(fetchMock.mock.calls[0]?.[1]?.credentials).toBe('omit');
    expect(auth.isAuthenticated()).toBe(false);
    legacyUnchanged();
  });

  it('ends only the isolated session after terminal refresh refusal', async () => {
    seedLegacy();
    const { auth, configureAuthCookies } = await runtime();
    configureAuthCookies(isolated);
    auth.setSession({ access: 'own', refresh: 'own-refresh' });
    vi.stubGlobal('fetch', vi.fn(async () => json({}, 401)));
    await expect(auth.refreshNow()).rejects.toMatchObject({ statusCode: 401 });
    expect(auth.isAuthenticated()).toBe(false);
    legacyUnchanged();
  });

  it('ignores legacy focus/storage changes and observes selected-cookie changes', async () => {
    seedLegacy();
    const { auth, configureAuthCookies } = await runtime();
    configureAuthCookies(isolated);
    const listener = vi.fn();
    const stop = auth.subscribe(listener);
    try {
      const before = auth.getSnapshot();
      write(legacyKeys[0], 'legacy-changed');
      window.dispatchEvent(new StorageEvent('storage', { key: 'cfg.auth.session_signal' }));
      window.dispatchEvent(new Event('focus'));
      await Promise.resolve();
      expect(auth.getSnapshot()).toBe(before);
      expect(listener).not.toHaveBeenCalled();
      write(ownKeys[0], 'selected-outside');
      window.dispatchEvent(new StorageEvent('storage', { key: 'cfg.auth.isolated.release_candidate.session_signal' }));
      await Promise.resolve();
      expect(auth.getToken()).toBe('selected-outside');
      expect(listener).toHaveBeenCalledTimes(1);
    } finally { stop(); }
  });

  it.each([false, true])('bulk cleanup all=%s preserves foreign cookies and unrelated namespaces', async (all) => {
    seedLegacy();
    const { auth, configureAuthCookies, cfgStorage } = await runtime();
    configureAuthCookies(isolated);
    auth.setSession({ access: 'own', refresh: 'own-refresh' });
    write('__Host-cfg.auth.isolated.unrelated.access_token', 'other');
    cfgStorage.clearAll({ all });
    expect(auth.isAuthenticated()).toBe(false);
    expect(document.cookie).toContain('__Host-cfg.auth.isolated.unrelated.access_token=other');
    legacyUnchanged();
  });

  it('bulk cleanup signs out a live page session even when the browser rejected its token cookie writes', async () => {
    seedLegacy();
    const { auth, configureAuthCookies, cfgStorage } = await runtime();
    configureAuthCookies(isolated);
    const blockWrites = vi.spyOn(document, 'cookie', 'set').mockImplementation(() => {});
    try {
      auth.setSession({ access: 'memory-only', refresh: 'memory-refresh' });
      const before = auth.getSnapshot();
      expect(before.isAuthenticated).toBe(true);
      expect(document.cookie).not.toContain(ownKeys[0] + '=');
      await Promise.resolve();
      const listener = vi.fn();
      const stop = auth.subscribe(listener);
      try {
        cfgStorage.clearAll();
        await Promise.resolve();
        const after = auth.getSnapshot();
        expect(after.isAuthenticated).toBe(false);
        expect(after.sessionVersion).toBeGreaterThan(before.sessionVersion);
        expect(auth.getRefreshToken()).toBeNull();
        expect(listener).toHaveBeenCalled();
        legacyUnchanged();
      } finally { stop(); }
    } finally { blockWrites.mockRestore(); }
  });

  it('keeps the legacy pair untouched when the isolated expiry timer settles', async () => {
    seedLegacy();
    vi.useFakeTimers();
    const { auth, configureAuthCookies } = await runtime();
    configureAuthCookies(isolated);
    const token = 'e30.' + btoa(JSON.stringify({ user_id: 7, exp: Math.floor(Date.now() / 1000) + 2 })) + '.sig';
    auth.setSession({ access: token, refresh: token });
    const stop = auth.subscribe(vi.fn());
    try {
      await vi.advanceTimersByTimeAsync(3000);
      expect(auth.isAuthenticated()).toBe(false);
      legacyUnchanged();
    } finally { stop(); }
  });

  it('shares one selected policy and session across separate module copies', async () => {
    seedLegacy();
    const first = await runtime();
    first.configureAuthCookies(isolated);
    vi.resetModules();
    const second = await runtime();
    second.configureAuthCookies(isolated);
    first.auth.setSession({ access: 'shared-selected', refresh: 'shared-selected-refresh' });
    expect(second.auth.getToken()).toBe('shared-selected');
    expect(second.auth.getSnapshot()).toBe(first.auth.getSnapshot());
    expect(() => second.configureAuthCookies({ mode: 'legacy' })).toThrow('already fixed');
    second.auth.clearSession();
    legacyUnchanged();
  });

  it('refuses late or conflicting configuration without changing the admitted policy', async () => {
    const api = await runtime();
    api.auth.getSnapshot();
    expect(() => api.configureAuthCookies(isolated)).toThrow('before any auth-store access');
    expect(() => api.configureAuthCookies({ mode: 'legacy' })).not.toThrow();
  });

  it('freezes the first explicit policy even before state is created', async () => {
    const { configureAuthCookies, auth } = await runtime();
    configureAuthCookies(isolated);
    configureAuthCookies({ ...isolated });
    expect(() => configureAuthCookies({ mode: 'isolated', namespace: 'other' })).toThrow('already fixed');
    expect(() => configureAuthCookies({ mode: 'legacy' })).toThrow('already fixed');
    expect(auth.getCookieDomain()).toBeNull();
  });

  it.each(['', 'Release', 'with.dots', 'with-hyphens', ' x', 'x'.repeat(49)])('rejects invalid namespace %j without creating state', async (namespace) => {
    const { configureAuthCookies } = await runtime();
    expect(() => configureAuthCookies({ mode: 'isolated', namespace })).toThrow(TypeError);
    expect(Reflect.get(globalThis, Symbol.for('djangocfg.api.auth'))).toBeUndefined();
  });

  it('keeps profile cache and old local token cleanup inside the chosen session', async () => {
    seedLegacy();
    const { auth, configureAuthCookies } = await runtime();
    configureAuthCookies(isolated);
    const { purgeLegacyTokenStorage } = await import('../../auth/hooks/legacyStorage');
    const { getCachedProfile, setCachedProfile, clearProfileCache } = await import('../../auth/hooks/useProfileCache');
    localStorage.setItem('cfg.profile.cache', 'unrelated-legacy-cache');
    const token = (kind: string) => 'e30.' + btoa(JSON.stringify({ user_id: 7, token_type: kind, cfg_session_id: 'a'.repeat(32) })) + '.sig';
    auth.setSession({ access: token('access'), refresh: token('refresh') });
    expect(getCachedProfile()).toBeNull();
    setCachedProfile({ ...USER, language: 'de' });
    expect(getCachedProfile()).toEqual(USER);
    expect(localStorage.getItem('cfg.auth.isolated.release_candidate.profile_cache')).not.toBeNull();
    clearProfileCache();
    expect(localStorage.getItem('cfg.profile.cache')).toBe('unrelated-legacy-cache');
    expect(purgeLegacyTokenStorage()).toEqual([]);
    legacyUnchanged();
  });
});
