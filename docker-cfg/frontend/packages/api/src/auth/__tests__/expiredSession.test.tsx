// @vitest-environment jsdom
/**
 * An old session ends on a final 401. A page that needs no sign-in stays where it is; a private one leads to the form.
 * Reported on 24 December 2026: a link to a home in a public catalogue opened the sign-in page.
 */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ hardReplace: vi.fn(), push: vi.fn(), replace: vi.fn(), hardPush: vi.fn() }));

vi.mock('next/navigation', () => ({
  usePathname: () => '/homes/42',
  useRouter: () => ({ push: nav.push, replace: nav.replace, back: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock('../hooks/useCfgRouter', () => {
  const router = { push: nav.push, replace: nav.replace, back: vi.fn(), hardPush: nav.hardPush, hardReplace: nav.hardReplace };
  return { useCfgRouter: () => router };
});

import { auth } from '../../runtime/auth';
import { configureApi } from '../../runtime/api-origin';
import { djangoFetch } from '../../runtime/orval-mutator';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { isPrivatePage, usePrivatePage } from '../hooks/usePrivatePage';

const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '');
const token = () => `${encode({ alg: 'HS256' })}.${encode({ user_id: '7', exp: Math.floor(Date.now() / 1000) + 3600 })}.s`;
const refused = () => new Response('{"detail":"no"}', { status: 401, headers: { 'content-type': 'application/json' } });

function Status() {
  return <p>{useAuth().status}</p>;
}
function Private({ active = true }: { active?: boolean }) {
  usePrivatePage(active);
  return null;
}

async function endTheSession(page: React.ReactNode) {
  auth.setSession({ access: token(), refresh: token() }, { newSession: true });
  const view = render(<AuthProvider config={{}}><Status />{page}</AuthProvider>);
  await djangoFetch('/api/homes/42/').catch(() => undefined);
  await waitFor(() => screen.getByText('anonymous'));
  return view;
}

beforeEach(() => {
  configureApi({ apiUrl: 'https://api.example.test' });
  vi.stubGlobal('fetch', vi.fn(async () => refused()));
});
afterEach(() => {
  auth.clearSession();
  window.localStorage.clear();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it('a page that needs no sign-in stays, and the session is gone', async () => {
  await endTheSession(<h1>A home</h1>);
  for (const move of Object.values(nav)) expect(move).not.toHaveBeenCalled();
  screen.getByText('A home');
  expect(auth.getToken()).toBeNull();
});

it('a private page leads to the sign-in page, once', async () => {
  await endTheSession(<Private />);
  expect(nav.hardReplace.mock.calls).toEqual([['/auth']]);
});

it('a layout that asks for no sign-in counts as public', async () => {
  await endTheSession(<Private active={false} />);
  expect(nav.hardReplace).not.toHaveBeenCalled();
});

it('a private page that was left is forgotten', () => {
  const { unmount } = render(<><Private /><Private /></>);
  expect(isPrivatePage()).toBe(true);
  unmount();
  expect(isPrivatePage()).toBe(false);
});
