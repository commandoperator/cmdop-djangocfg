// Storybook / test-only. A fixed, signed-in account's settings network for stories that mount the built-in
// Settings sections or the 2FA setup: answered at the `fetch` level, so the real generated client and React Query
// hooks run unchanged, and the same answers come back on a laptop and on Stage 2 (no live backend, no random data).
// Any other request is refused and recorded, so a new call shows up as a failing story rather than a live request.

import { hasApiOrigin, setApiOrigin } from '@djangocfg/api';

/** What the fake account looks like. */
export interface AccountApiScript {
  /** An authenticator is set up (the security block shows it as on). */
  twoFactor?: boolean;
  /** The sign-in providers the server offers; none by default. */
  providers?: readonly ('github' | 'google')[];
  /** "Sign out everywhere else" answers 503. */
  signOutOthersFails?: boolean;
}

export interface AccountApiMock {
  /** Every request the page made, as `METHOD path`. */
  readonly calls: readonly string[];
  /** Requests nothing here answers; always empty in a healthy story. */
  readonly unexpected: readonly string[];
}

/** Placeholder API origin for stories that configure none; requests never leave the page. */
const MOCK_API_ORIGIN = 'https://api.storybook.invalid';

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const PROVIDER_NAMES = { github: 'GitHub', google: 'Google' } as const;
const SECRET = 'JBSWY3DPEHPK3PXP';
const CREATED = '2026-01-15T10:00:00Z';

let active: AccountApiMock | null = null;

/** The mock a story's `beforeEach` installed. */
export const getAccountApiMock = (): AccountApiMock => {
  if (!active) throw new Error('mockAccountApi: no mock is installed; add `beforeEach: accountApiMock()` to the story.');
  return active;
};

const install = (script: AccountApiScript): (() => void) => {
  const calls: string[] = [];
  const unexpected: string[] = [];
  active = { calls, unexpected };

  const answer = (method: string, path: string): Response | null => {
    if (method === 'GET' && path.endsWith('/totp/devices/')) {
      return json(200, {
        devices: script.twoFactor
          ? [{ id: '00000000-0000-4000-8000-000000000001', name: 'Authenticator', is_primary: true, status: 'active', created_at: CREATED, confirmed_at: CREATED, last_used_at: null }]
          : [],
        has_2fa_enabled: Boolean(script.twoFactor),
      });
    }
    if (method === 'POST' && (path.endsWith('/totp/setup/') || path.endsWith('/totp/setup/required/'))) {
      return json(200, {
        device_id: '00000000-0000-4000-8000-000000000001',
        secret: SECRET,
        provisioning_uri: `otpauth://totp/Example:jane.cooper%40example.com?secret=${SECRET}&issuer=Example`,
        qr_code_base64: '',
        expires_in: 600,
      });
    }
    if (method === 'POST' && path.endsWith('/totp/setup/required/confirm/')) {
      return json(200, {
        message: '2FA enabled successfully',
        backup_codes: Array.from({ length: 10 }, (_, i) => `a1b2c3d${i}`),
        backup_codes_warning: 'Store these codes securely. They will not be shown again.',
        access_token: 'mock-access',
        refresh_token: 'mock-refresh',
        user: { id: 1, email: 'jane.cooper@example.com' },
      });
    }
    if (method === 'GET' && path.endsWith('/oauth/providers/')) {
      return json(200, { providers: (script.providers ?? []).map((id) => ({ id, name: PROVIDER_NAMES[id], icon: id })) });
    }
    if (method === 'GET' && path.endsWith('/oauth/connections/')) return json(200, []);
    if (method === 'POST' && path.endsWith('/token/sign-out-others/')) {
      return script.signOutOthersFails ? json(503, { detail: 'Unavailable' }) : json(200, { access: 'mock-access-2', refresh: 'mock-refresh-2' });
    }
    if (method === 'GET' && path.endsWith('/accounts/api-key/')) {
      return json(200, { key: 'cfg_mock_0000000000000000', reissued_at: null, created_at: CREATED });
    }
    return null;
  };

  // The real client resolves an API origin before it calls `fetch`; a story with none gets a placeholder for its
  // duration (the routes match on the path only), and nothing is left behind for the next story.
  const ownsOrigin = !hasApiOrigin();
  if (ownsOrigin) setApiOrigin(MOCK_API_ORIGIN);

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const path = new URL(request.url).pathname;
    calls.push(`${request.method} ${path}`);
    const response = answer(request.method, path);
    if (response) return response;
    unexpected.push(`${request.method} ${request.url}`);
    return json(501, { detail: 'Not faked in this story.' });
  };

  return () => {
    globalThis.fetch = originalFetch;
    if (ownsOrigin) setApiOrigin(null);
    active = null;
  };
};

/**
 * A story `beforeEach`: fakes the account endpoints the Settings sections and the 2FA setup call.
 *
 * ```ts
 * beforeEach: accountApiMock({ twoFactor: true }),
 * ```
 */
export const accountApiMock =
  (script: AccountApiScript = {}) =>
  (): (() => void) =>
    install(script);
