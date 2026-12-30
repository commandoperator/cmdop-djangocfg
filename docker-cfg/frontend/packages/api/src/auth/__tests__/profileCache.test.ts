/**
 * Profile cache tests (auth/hooks/useProfileCache.ts).
 *
 * The profile cache is a localStorage entry that lets the app render "logged in"
 * UI without an API round-trip. It is DIRECTLY implicated in the stuck-auth bug:
 * a cached profile left behind by a now-dead session made AuthContext skip the
 * API and treat the user as authenticated. So the cache must expire on TTL,
 * invalidate on version bump, and fail CLOSED on corruption (return null + clear)
 * rather than surfacing garbage.
 *
 * The module reads `window.localStorage` / `Date.now()` at call time; we install
 * a fake storage on globalThis before import and drive time via vi.setSystemTime.
 */

import { CFG } from '../../_api/generated/runtime/cfg';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { USER } from '../../../smoke/harness';

const principal = vi.hoisted(() => ({ id: '7' as string | null, authenticated: true }));
const admission = vi.hoisted(() => ({ id: 'a'.repeat(32) as string | undefined, issuer: 'one' }));
const token = (kind: string) => 'e30.' + btoa(JSON.stringify({
  user_id: principal.id, token_type: kind, cfg_session_id: admission.id, iss: admission.issuer,
})) + '.sig';
vi.mock('../../runtime/auth', () => ({ auth: { getRefreshToken: () => token('refresh'), getSnapshot: () => ({ accessToken: token('access'), principalId: principal.id, isAuthenticated: principal.authenticated }) } }));

function installBrowserStorage() {
  const map = new Map<string, string>();
  const storage = {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    get length() { return map.size; },
  };
  // useBase64 checks `isDev` via env and uses window for btoa/atob; provide both.
  vi.stubGlobal('window', { localStorage: storage });
  vi.stubGlobal('localStorage', storage);
  return map;
}

const CACHE_KEY = 'cfg.profile.cache';
const NOW = 1_800_000_000_000;

// Minimal User-shaped object; the cache is generic over its shape.
const sampleUser = USER;

describe('profile cache', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    principal.id = '7';
    principal.authenticated = true;
    admission.id = 'a'.repeat(32);
    admission.issuer = 'one';
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(['login', 'issuer', 'legacy'])('rejects a persisted role after same-user %s change', async (change) => {
    const map = installBrowserStorage();
    const { setCachedProfile, getCachedProfile } = await import('../hooks/useProfileCache');
    setCachedProfile({ ...sampleUser, is_staff: true });
    expect(getCachedProfile()?.is_staff).toBe(true);
    if (change === 'issuer') admission.issuer = 'two';
    else admission.id = change === 'login' ? 'b'.repeat(32) : undefined;
    expect(getCachedProfile()).toBeNull();
    expect(map.has(CACHE_KEY)).toBe(false);
    if (change === 'legacy') {
      setCachedProfile(sampleUser);
      expect(map.has(CACHE_KEY)).toBe(false);
    }
  });

  it('round-trips a profile set→get within TTL', async () => {
    installBrowserStorage();
    const { setCachedProfile, getCachedProfile } = await import('../hooks/useProfileCache');
    setCachedProfile(sampleUser);
    expect(getCachedProfile()).toEqual(sampleUser);
  });

  it('rejects another account cache, including a correctly shaped legacy unbound entry', async () => {
    const map = installBrowserStorage();
    const { setCachedProfile, getCachedProfile } = await import('../hooks/useProfileCache');
    const { encodeBase64 } = await import('../hooks/useBase64');
    setCachedProfile(sampleUser);
    principal.id = '8';
    expect(getCachedProfile()).toBeNull();
    expect(map.has(CACHE_KEY)).toBe(false);
    map.set(CACHE_KEY, encodeBase64(JSON.stringify({ version: 1, data: sampleUser, timestamp: NOW, ttl: 10_000 })));
    principal.id = '7';
    expect(getCachedProfile()).toBeNull();
    expect(map.has(CACHE_KEY)).toBe(false);
  });

  it('rejects unknown or ended session bindings and never persists them', async () => {
    const map = installBrowserStorage();
    const { setCachedProfile, getCachedProfile } = await import('../hooks/useProfileCache');
    setCachedProfile(sampleUser);
    principal.id = null;
    expect(getCachedProfile()).toBeNull();
    setCachedProfile(sampleUser);
    expect(map.has(CACHE_KEY)).toBe(false);
    principal.id = '7';
    principal.authenticated = false;
    setCachedProfile(sampleUser);
    expect(getCachedProfile()).toBeNull();
  });

  it('does not let a stale write remove or replace the current account cache', async () => {
    installBrowserStorage();
    const { setCachedProfile, getCachedProfile } = await import('../hooks/useProfileCache');
    principal.id = '8';
    const currentUser = { ...sampleUser, id: 8 };
    setCachedProfile(currentUser);
    setCachedProfile(sampleUser);
    expect(getCachedProfile()).toEqual(currentUser);
  });

  it('rejects a cache whose profile contradicts its binding', async () => {
    const map = installBrowserStorage();
    const { setCachedProfile, getCachedProfile } = await import('../hooks/useProfileCache');
    const { encodeBase64 } = await import('../hooks/useBase64');
    setCachedProfile(sampleUser);
    map.set(CACHE_KEY, encodeBase64(JSON.stringify({ version: 4, contract: CFG.contract, admission: admission.id, issuer: admission.issuer, principalId: '7', data: { ...sampleUser, id: 8 }, timestamp: NOW, ttl: 10_000 })));
    expect(getCachedProfile()).toBeNull();
    expect(map.has(CACHE_KEY)).toBe(false);
  });

  it('takes its own entry, and none from another contract or with a broken profile', async () => {
    const map = installBrowserStorage();
    const { getCachedProfile } = await import('../hooks/useProfileCache');
    const { encodeBase64 } = await import('../hooks/useBase64');
    const entry = { version: 4, contract: CFG.contract, admission: admission.id, issuer: admission.issuer, principalId: '7', data: sampleUser, timestamp: NOW, ttl: 10_000 };
    const put = (value: unknown) => map.set(CACHE_KEY, encodeBase64(JSON.stringify(value)));
    put(entry);
    expect(getCachedProfile()).toEqual(sampleUser);
    for (const wrong of [{ contract: '1.0.0' }, { data: { ...sampleUser, email: 5 } }, { data: null }, { ttl: -1 }, { timestamp: 'now' }]) {
      put({ ...entry, ...wrong });
      expect(getCachedProfile()).toBeNull();
      expect(map.has(CACHE_KEY)).toBe(false);
    }
  });

  it('returns null when nothing is cached', async () => {
    installBrowserStorage();
    const { getCachedProfile } = await import('../hooks/useProfileCache');
    expect(getCachedProfile()).toBeNull();
  });

  it('expires after TTL and clears the entry', async () => {
    const map = installBrowserStorage();
    const { setCachedProfile, getCachedProfile } = await import('../hooks/useProfileCache');
    setCachedProfile(sampleUser, { ttl: 1000 });
    expect(getCachedProfile()).toEqual(sampleUser);

    vi.setSystemTime(NOW + 1001); // just past TTL
    expect(getCachedProfile()).toBeNull();
    expect(map.has(CACHE_KEY)).toBe(false); // expired cache is purged
  });

  it('keeps the profile right up to the TTL boundary', async () => {
    installBrowserStorage();
    const { setCachedProfile, getCachedProfile } = await import('../hooks/useProfileCache');
    setCachedProfile(sampleUser, { ttl: 1000 });
    vi.setSystemTime(NOW + 1000); // exactly TTL — age === ttl, not yet "> ttl"
    expect(getCachedProfile()).toEqual(sampleUser);
  });

  it('invalidates on a cache-version mismatch (migration safety)', async () => {
    const map = installBrowserStorage();
    const { getCachedProfile } = await import('../hooks/useProfileCache');
    const { encodeBase64 } = await import('../hooks/useBase64');
    // Hand-write an entry from a FUTURE/old version.
    const stale = { version: 999, data: sampleUser, timestamp: NOW, ttl: 10_000 };
    map.set(CACHE_KEY, encodeBase64(JSON.stringify(stale)));
    expect(getCachedProfile()).toBeNull();
    expect(map.has(CACHE_KEY)).toBe(false);
  });

  it('fails closed on corrupt cache data (returns null + clears)', async () => {
    const map = installBrowserStorage();
    const { getCachedProfile } = await import('../hooks/useProfileCache');
    map.set(CACHE_KEY, 'this-is-not-valid-encoded-json');
    expect(getCachedProfile()).toBeNull();
    expect(map.has(CACHE_KEY)).toBe(false);
  });

  it('clearProfileCache removes the entry', async () => {
    const map = installBrowserStorage();
    const { setCachedProfile, clearProfileCache } = await import('../hooks/useProfileCache');
    setCachedProfile(sampleUser);
    expect(map.has(CACHE_KEY)).toBe(true);
    clearProfileCache();
    expect(map.has(CACHE_KEY)).toBe(false);
  });

  it('hasValidCache reflects presence + freshness', async () => {
    installBrowserStorage();
    const { setCachedProfile, hasValidCache } = await import('../hooks/useProfileCache');
    expect(hasValidCache()).toBe(false);
    setCachedProfile(sampleUser, { ttl: 500 });
    expect(hasValidCache()).toBe(true);
    vi.setSystemTime(NOW + 501);
    expect(hasValidCache()).toBe(false);
  });

  it('getCacheMetadata reports age / ttl / expiresIn', async () => {
    installBrowserStorage();
    const { setCachedProfile, getCacheMetadata } = await import('../hooks/useProfileCache');
    expect(getCacheMetadata()).toEqual({ exists: false });

    setCachedProfile(sampleUser, { ttl: 10_000 });
    vi.setSystemTime(NOW + 3_000);
    const meta = getCacheMetadata();
    expect(meta).toMatchObject({ exists: true, age: 3_000, ttl: 10_000, expiresIn: 7_000 });
  });

  it('getCacheMetadata clamps expiresIn to 0 once expired', async () => {
    installBrowserStorage();
    const { setCachedProfile, getCacheMetadata } = await import('../hooks/useProfileCache');
    setCachedProfile(sampleUser, { ttl: 1_000 });
    vi.setSystemTime(NOW + 5_000);
    expect(getCacheMetadata()?.expiresIn).toBe(0);
  });
});
