// @vitest-environment jsdom
/**
 * Where a finished sign-in goes: one rule for every method (a code, a password, a second factor, a provider).
 * The page the person was on their way to > `routes.afterSignIn` > `redirectUrl` > `routes.defaultCallback`.
 */
import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ path: '/somewhere', push: vi.fn(), hardPush: vi.fn() }));
const api = vi.hoisted(() => ({ profile: vi.fn() }));

vi.mock('next/navigation', () => ({
  usePathname: () => nav.path,
  useRouter: () => ({ push: nav.push, replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock('../hooks/useCfgRouter', () => {
  const router = { push: nav.push, replace: vi.fn(), back: vi.fn(), hardPush: nav.hardPush, hardReplace: vi.fn() };
  return { useCfgRouter: () => router };
});
vi.mock('../../_api/endpoints', async (original) => ({ ...(await original<object>()), cfgAccountsProfileRetrieve: api.profile }));

import { auth } from '../../runtime/auth';
import { configureApi } from '../../runtime/api-origin';
import { AuthProvider } from '../context/AuthContext';
import type { AuthConfig, UserProfile } from '../context/types';
import { useAfterSignIn } from '../hooks/useAfterSignIn';

const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '');
const token = (id: string) => `${encode({ alg: 'HS256' })}.${encode({ user_id: id, exp: Math.floor(Date.now() / 1000) + 3600 })}.s`;
const profileOf = (over: object) => ({ id: 7, email: 'a@example.test', is_staff: false, ...over });
const byRole = (user: UserProfile) => (user.is_staff ? '/admin' : '/orders');

function signedIn(routes: AuthConfig['routes']) {
  auth.setSession({ access: token('7'), refresh: token('7') }, { newSession: true });
  const wrapper = ({ children }: { children: React.ReactNode }) => <AuthProvider config={{ routes }}>{children}</AuthProvider>;
  return renderHook(() => useAfterSignIn(), { wrapper }).result;
}

const landed = async (go: { current: (url?: string) => void }, url?: string) => {
  act(() => go.current(url));
  await waitFor(() => expect(nav.hardPush).toHaveBeenCalledTimes(1), { timeout: 6000 });
  return nav.hardPush.mock.calls[0]![0];
};

beforeEach(() => {
  configureApi({ apiUrl: 'https://api.example.test' });
  api.profile.mockResolvedValue(profileOf({}));
  nav.path = '/somewhere';
});
afterEach(() => {
  auth.clearSession();
  window.sessionStorage.clear();
  window.localStorage.clear();
  vi.clearAllMocks();
});

it("uses the project's own landing page, not a fixed /private", async () => {
  expect(await landed(signedIn({ defaultCallback: '/dashboard' }))).toBe('/dashboard');
});

it('the form decides over the default, the person over the form', async () => {
  expect(await landed(signedIn({ defaultCallback: '/dashboard' }), '/home')).toBe('/home');
  nav.hardPush.mockClear();
  expect(await landed(signedIn({ afterSignIn: byRole }), '/home')).toBe('/orders');
});

it('staff and a customer land on their own pages', async () => {
  api.profile.mockResolvedValue(profileOf({ is_staff: true }));
  expect(await landed(signedIn({ afterSignIn: byRole }))).toBe('/admin');
});

it('the page the person was on their way to comes first, once', async () => {
  window.sessionStorage.setItem('cfg.auth.redirect_url', JSON.stringify('/orders/5?tab=files'));
  const go = signedIn({ afterSignIn: () => '/admin' });
  expect(await landed(go)).toBe('/orders/5?tab=files');
  nav.hardPush.mockClear();
  expect(await landed(go)).toBe('/admin');
});

it.each([
  ['nothing', () => null],
  ['the sign-in page', () => '/auth/?x=1'],
  ['an error', () => { throw new Error('x'); }],
])('a choice that gives %s falls back to the default', async (_name, afterSignIn) => {
  expect(await landed(signedIn({ defaultCallback: '/dashboard', afterSignIn }))).toBe('/dashboard');
});

it('a profile that does not load, or hangs, keeps nobody on the sign-in page', async () => {
  api.profile.mockRejectedValue(new Error('500'));
  expect(await landed(signedIn({ defaultCallback: '/dashboard', afterSignIn: byRole }))).toBe('/dashboard');
  nav.hardPush.mockClear();
  api.profile.mockReturnValue(new Promise(() => undefined));
  expect(await landed(signedIn({ defaultCallback: '/dashboard', afterSignIn: byRole }))).toBe('/dashboard');
}, 12_000);

it('a signed-in person who opens the sign-in page goes to their page', async () => {
  nav.path = '/auth';
  signedIn({ afterSignIn: byRole });
  await waitFor(() => expect(nav.push).toHaveBeenCalledWith('/orders'));
  expect(nav.push).toHaveBeenCalledTimes(1);
});

it('without a provider the form still leaves', () => {
  const { result } = renderHook(() => useAfterSignIn());
  act(() => result.current('/home'));
  expect(nav.hardPush).toHaveBeenCalledWith('/home');
});
