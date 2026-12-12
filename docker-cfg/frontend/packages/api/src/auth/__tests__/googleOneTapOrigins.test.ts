// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://market.example.test/fr/"}
import { afterEach, expect, it, vi } from 'vitest';

import { getCfgAccountsProfileRetrieveUrl, getCfgAccountsTokenRefreshCreateUrl } from '../../_api/endpoints';
import { configureApi, resolveApiUrl } from '../../runtime/api-origin';
import { resetRuntimeSlots } from '../../runtime/__tests__/reset-runtime';
import { startGoogleOneTap } from '../hooks/googleOneTap';

const page = window.location.origin;
const api = 'https://api.example.test';
let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, Symbol.for('djangocfg.google-one-tap.owner'));
  document.querySelectorAll('script').forEach(script => script.remove());
  resetRuntimeSlots();
});

it.each([
  [api, page],
  [page + '/proxy', page + '/proxy'],
])('keeps One Tap cookie-bound with API base %s', async (base, oneTapBase) => {
  configureApi({ apiUrl: base });
  const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => Response.json(
    url.endsWith('/challenge/')
      ? { client_id: 'fixture', nonce: 'fixture', attempt_id: 'fixture', expires_in: 90 }
      : { requires_2fa: true, session_id: 'fixture' }
  ));
  vi.stubGlobal('fetch', fetchMock);
  const initialize = vi.fn();
  const secondFactor = vi.fn();
  dispose = startGoogleOneTap({ onSecondFactor: secondFactor, onSignedIn: vi.fn() });
  await vi.waitFor(() => expect(document.querySelector('script')).toBeTruthy());
  vi.stubGlobal('google', { accounts: { id: { initialize, prompt: vi.fn(), cancel: vi.fn() } } });
  document.querySelector('script')!.dispatchEvent(new Event('load'));
  initialize.mock.calls[0]![0].callback({ credential: 'fixture' });
  await vi.waitFor(() => expect(secondFactor).toHaveBeenCalledWith('fixture'));
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
    oneTapBase + '/cfg/accounts/oauth/google/one-tap/challenge/',
    oneTapBase + '/cfg/accounts/oauth/google/one-tap/exchange/',
  ]);
  for (const [, init] of fetchMock.mock.calls) {
    expect(init).toMatchObject({ method: 'POST', credentials: 'same-origin', redirect: 'error', cache: 'no-store' });
    const headers = new Headers(init?.headers);
    expect(headers.get('X-CFG-One-Tap')).toBe('1');
    expect(headers.has('Authorization')).toBe(false);
  }
  expect(resolveApiUrl(getCfgAccountsProfileRetrieveUrl())).toBe(base + '/cfg/accounts/profile/');
  expect(resolveApiUrl(getCfgAccountsTokenRefreshCreateUrl())).toBe(base + '/cfg/accounts/token/refresh/');
});
