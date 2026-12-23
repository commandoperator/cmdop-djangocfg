// @vitest-environment jsdom
/** `auth.freshToken()`: the token for a request of the caller's own, renewed only when it has run out. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { resetRuntimeSlots } from './reset-runtime';

const jwt = (name: string, seconds: number) => {
  const part = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '');
  return `${part({ alg: 'none' })}.${part({ user_id: '1', name, exp: Math.floor(Date.now() / 1000) + seconds })}.x`;
};
const live = jwt('live', 3600);
const dead = jwt('dead', -60);
const next = jwt('next', 3600);
const refresh = jwt('refresh', 86_400);

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

async function load(access: string | null, reply?: () => Response | Error) {
  const call = vi.fn(async () => {
    const got = reply?.() ?? new Error('test: a request nobody expected');
    if (got instanceof Error) throw got;
    return got;
  });
  vi.stubGlobal('fetch', call);
  (await import('../api-origin')).configureApi({ apiUrl: 'https://api.example.test' });
  const { auth } = await import('../auth');
  if (access) auth.setSession({ access, refresh });
  const expired = vi.fn();
  auth.onSessionExpired(expired);
  return { auth, call, expired };
}

beforeEach(() => {
  vi.unstubAllGlobals();
  resetRuntimeSlots();
  for (const cookie of document.cookie.split(';')) document.cookie = `${cookie.split('=')[0]?.trim()}=; Max-Age=0; Path=/`;
  vi.resetModules();
});

describe('auth.freshToken()', () => {
  it('gives a live token without a request, and null to a guest', async () => {
    const signedIn = await load(live);
    expect(await signedIn.auth.freshToken()).toBe(live);
    signedIn.auth.clearSession();
    expect(await signedIn.auth.freshToken()).toBeNull();
    expect(signedIn.call).not.toHaveBeenCalled();
  });

  it('renews a token that has run out, once for callers at the same moment, and keeps the refresh token', async () => {
    const { auth, call } = await load(dead, () => answer({ access: next, refresh }));
    expect(await Promise.all([auth.freshToken(), auth.freshToken(), auth.freshToken()])).toEqual([next, next, next]);
    expect(call).toHaveBeenCalledTimes(1);
    expect(auth.getRefreshToken()).toBe(refresh);
  });

  it('is null when the server ends the session', async () => {
    const { auth, expired } = await load(dead, () => answer({ detail: 'Token is blacklisted' }, 401));
    expect(await auth.freshToken()).toBeNull();
    expect(expired).toHaveBeenCalledTimes(1);
    expect(auth.isAuthenticated()).toBe(false);
  });

  it('rejects and keeps the session when the API cannot be reached or fails', async () => {
    const replies: Array<() => Response | Error> = [() => new TypeError('offline'), () => answer({}, 503), () => answer({ access: next })];
    const { auth, expired } = await load(dead, () => replies.shift()!());
    await expect(auth.freshToken()).rejects.toMatchObject({ name: 'NetworkError' });
    await expect(auth.freshToken()).rejects.toMatchObject({ statusCode: 503 });
    expect(expired).not.toHaveBeenCalled();
    expect(await auth.freshToken()).toBe(next);
  });
});
