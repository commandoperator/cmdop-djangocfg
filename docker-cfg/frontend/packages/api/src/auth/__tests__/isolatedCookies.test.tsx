// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://rc.example.test/"}
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetPage } from '../../../smoke/harness';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => '/catalog',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('../hooks/useCfgRouter', () => ({
  useCfgRouter: () => ({ push: vi.fn(), replace: vi.fn(), hardPush: vi.fn(), hardReplace: vi.fn() }),
}));
vi.mock('../utils/logger', () => ({
  authLogger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
const cookies = { mode: 'isolated', namespace: 'release_candidate' } as const;
beforeEach(resetPage);
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe('AuthProvider isolated bootstrap', () => {
  it('configures before AccountsProvider/useSession and never requests an inherited profile or refresh', async () => {
    document.cookie = 'cfg.auth.access_token=legacy-access; Path=/';
    document.cookie = 'cfg.auth.refresh_token=legacy-refresh; Path=/';
    localStorage.setItem('cfg.auth.access_token', 'old-local-token');
    localStorage.setItem('djangocfg.timezone', 'Asia/Makassar');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { AuthProvider, useAuth } = await import('../context/AuthContext');
    expect(Reflect.get(globalThis, Symbol.for('djangocfg.api.auth'))).toBeUndefined();
    const renders: string[] = [];
    function Probe() {
      const state = useAuth();
      renders.push(state.status);
      return <span data-testid="status">{state.status}</span>;
    }
    render(<AuthProvider config={{ cookies, apiUrl: 'https://api.example.test' }}><Probe /></AuthProvider>);
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('anonymous'));
    expect(renders).not.toContain('authenticated');
    const { auth } = await import('../../runtime/auth');
    expect(auth.clientHeaders()['X-Timezone']).toBe('Asia/Makassar');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(document.cookie).toContain('cfg.auth.access_token=legacy-access');
    expect(document.cookie).toContain('cfg.auth.refresh_token=legacy-refresh');
    expect(localStorage.getItem('cfg.auth.access_token')).toBe('old-local-token');
  });

  it.each(['explicit', 'environment'] as const)('rejects %s SSO before creating the auth store', async (source) => {
    if (source === 'environment') vi.stubEnv('NEXT_PUBLIC_AUTH_HOST', 'auth.example.test');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { AuthProvider } = await import('../context/AuthContext');
    const config = { cookies, ...(source === 'explicit' ? { sso: true as const } : {}) };
    expect(() => render(<AuthProvider config={config}><span>child</span></AuthProvider>)).toThrow('cannot be combined');
    expect(Reflect.get(globalThis, Symbol.for('djangocfg.api.auth'))).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('honors direct bootstrap when the provider has no separate cookie setting', async () => {
    const { configureAuthCookies } = await import('../../runtime/auth');
    configureAuthCookies(cookies);
    const { AuthProvider, useAuth } = await import('../context/AuthContext');
    function Probe() { return <span data-testid="status">{useAuth().status}</span>; }
    render(<AuthProvider><Probe /></AuthProvider>);
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('anonymous'));
  });
});
