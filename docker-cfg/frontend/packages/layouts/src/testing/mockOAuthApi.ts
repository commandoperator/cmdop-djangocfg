// Storybook / test-only. The one place that fakes the OAuth network for stories:
// `GET /oauth/providers/`, `POST /oauth/<provider>/authorize/` and
// `POST /oauth/<provider>/callback/`, answered at the `fetch` level so the real
// generated client, `useOAuthProviders` and `useOAuthLogin` all run unchanged.
// Any other request is refused, so no story can reach a real backend.

import { hasApiOrigin, setApiOrigin } from '@djangocfg/api';
import { CFG_KEYS, cfgStorage } from '@djangocfg/api/storage';
import type { OAuthFailureCode, OAuthProviderId } from '@djangocfg/api/auth';

/** Codes the backend returns in `{ error }` (the closed set of the OpenAPI enum). */
export type OAuthServerErrorCode = Exclude<OAuthFailureCode, 'cancelled' | 'unknown_provider'>;

/** HTTP status per code, from the backend contract table. Exhaustive: a new code fails typecheck. */
const STATUS: Record<OAuthServerErrorCode, number> = {
  oauth_disabled: 404,
  github_oauth_disabled: 404,
  origin_not_allowed: 400,
  missing_redirect_uri: 400,
  invalid_state: 400,
  oauth_exchange_failed: 400,
  invalid_id_token: 400,
  email_missing: 400,
  email_not_verified: 400,
  hosted_domain_not_allowed: 403,
  account_inactive: 403,
  link_not_allowed: 403,
  registration_closed: 403,
  rate_limited: 429,
  provider_unavailable: 502,
  server_error: 500,
  not_found: 404,
  second_factor_required: 403,
  already_linked: 409,
};

/** Every code the server can answer with, for parametrised stories. */
export const OAUTH_SERVER_ERROR_CODES = Object.keys(STATUS) as OAuthServerErrorCode[];

export interface OAuthApiScript {
  /** The enabled providers in display order; `pending` never answers, `unavailable` fails the request. */
  providers?: readonly OAuthProviderId[] | 'pending' | 'unavailable';
  /** `ok` returns the provider URL and a state; `pending` never answers; a code answers with that error. */
  authorize?: 'ok' | 'pending' | OAuthServerErrorCode;
  /** `ok` returns a session; `pending` never answers; a code answers with that error. */
  callback?: 'ok' | 'pending' | OAuthServerErrorCode;
  isNewUser?: boolean;
  /** Connecting from inside: its start, and its end after the provider. */
  link?: 'ok' | OAuthServerErrorCode;
  linkComplete?: 'ok' | OAuthServerErrorCode;
  /** What the signed-in account has connected already. */
  connected?: readonly OAuthProviderId[];
  /** The account has an authenticator app. */
  authenticator?: boolean;
}

export interface OAuthApiCall {
  method: string;
  path: string;
  provider?: OAuthProviderId;
  body?: unknown;
}

export interface OAuthApiMock {
  /** Every request the page made, in order. */
  readonly calls: readonly OAuthApiCall[];
  /** Requests nothing here answers; always empty in a healthy story. */
  readonly unexpected: readonly string[];
  /** Full-page navigations the page attempted (cancelled, so the story stays put). */
  readonly navigations: readonly string[];
  /** Change the answers mid-story. */
  set(patch: OAuthApiScript): void;
}

export interface OAuthApiSeed {
  /** The `state` this browser stored when it started a flow (what a returning callback is checked against). */
  state?: string;
  provider?: OAuthProviderId;
  /** The back-url a route guard saved before sending the visitor to sign in. */
  savedRedirect?: string;
  /** This tab came with a provider that was refused, a minute ago. */
  offer?: OAuthProviderId;
  /** Where a link began: a path, or `sign-in`. */
  linkReturn?: string;
}

const PROVIDER_NAMES: Record<OAuthProviderId, string> = { github: 'GitHub', google: 'Google' };

const PROVIDER_URLS: Record<OAuthProviderId, string> = {
  github: 'https://github.com/login/oauth/authorize',
  google: 'https://accounts.google.com/o/oauth2/v2/auth',
};

/** The state the mocked `authorize` hands out. */
export const mockOAuthState = (provider: OAuthProviderId): string => `mock-state-${provider}`;

const ROUTE = /\/oauth\/(?:(providers)|(github|google)\/(authorize|callback|link|link\/complete)|(connections|disconnect))\/?$/;
const DEVICES = /\/totp\/devices\/?$/;

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** The address the mocked provider proved when registration is closed. */
export const MOCK_REFUSED_EMAIL = 'jane.private@example.com';

const failure = (code: OAuthServerErrorCode): Response =>
  json(STATUS[code], {
    error: code,
    error_description: `Mock server answered ${code}.`,
    ...(code === 'registration_closed' || code === 'link_not_allowed' ? { email: MOCK_REFUSED_EMAIL } : {}),
  });

const NEVER = new Promise<Response>(() => {});

let active: OAuthApiMock | null = null;

/** The mock a story's `beforeEach` installed. */
export const getOAuthApiMock = (): OAuthApiMock => {
  if (!active) throw new Error('mockOAuthApi: no mock is installed; add `beforeEach: oauthApiMock({...})` to the story.');
  return active;
};

/**
 * Write what a returning visitor would have in this browser.
 * Safe to call again (a remounted story starts from a known storage).
 */
export const seedOAuthBrowser = ({ state, provider, savedRedirect, offer, linkReturn }: OAuthApiSeed): void => {
  cfgStorage.remove(CFG_KEYS.oauthState.key);
  cfgStorage.remove(CFG_KEYS.oauthProvider.key);
  cfgStorage.remove(CFG_KEYS.oauthOffer.key);
  cfgStorage.remove(CFG_KEYS.oauthLinkReturn.key);
  if (offer) cfgStorage.write(CFG_KEYS.oauthOffer.key, `${offer} ${Date.now() + 60_000}`);
  if (linkReturn) cfgStorage.write(CFG_KEYS.oauthLinkReturn.key, linkReturn);
  if (state) cfgStorage.write(CFG_KEYS.oauthState.key, state);
  if (provider) cfgStorage.write(CFG_KEYS.oauthProvider.key, provider);
  if (savedRedirect !== undefined) {
    // The redirect manager stores its value JSON-encoded.
    window.sessionStorage.setItem(CFG_KEYS.redirectUrl.key, JSON.stringify(savedRedirect));
  }
};

interface NavigationEventLike extends Event {
  destination: { url: string; sameDocument: boolean };
}
interface NavigationLike {
  addEventListener(type: 'navigate', listener: (event: NavigationEventLike) => void): void;
  removeEventListener(type: 'navigate', listener: (event: NavigationEventLike) => void): void;
}

/**
 * Install the fake OAuth network for one story and capture full-page
 * navigations (the redirect to the provider, the redirect after sign-in) so the
 * iframe is never navigated away. Returns the story cleanup.
 */
/** Placeholder API origin for stories that configure none; requests never leave the page. */
const MOCK_API_ORIGIN = 'https://api.storybook.invalid';

const install = (initial: OAuthApiScript): (() => void) => {
  const script: OAuthApiScript = { providers: [], authorize: 'ok', callback: 'ok', ...initial };
  const calls: OAuthApiCall[] = [];
  const unexpected: string[] = [];
  const navigations: string[] = [];
  const answered: string[] = [];

  const mock: OAuthApiMock = {
    calls,
    unexpected,
    navigations,
    set: (patch) => {
      Object.assign(script, patch);
    },
  };

  // The real client resolves an API origin before it calls `fetch`; without one it throws before the fake network
  // sees the request. A story with no configured origin gets a placeholder one for its duration (the routes below
  // match on the path only), and nothing is left behind for the next story.
  const ownsOrigin = !hasApiOrigin();
  if (ownsOrigin) setApiOrigin(MOCK_API_ORIGIN);

  // A page leaves once, and its router drops every navigation after the first. Stories share one page, where the mock cancels the leaving: as after
  // the back button, the next story may leave again.
  window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const path = new URL(request.url).pathname;
    const match = ROUTE.exec(path);
    if (DEVICES.test(path)) {
      calls.push({ method: request.method, path });
      answered.push(request.url);
      return json(200, { devices: [], has_2fa_enabled: script.authenticator ?? false });
    }
    if (!match) {
      unexpected.push(`${request.method} ${request.url}`);
      throw new TypeError(`mockOAuthApi: unexpected request ${request.method} ${request.url}`);
    }

    const [, providersRoute, providerId, action, own] = match;
    const provider = providerId as OAuthProviderId | undefined;
    const body = request.method === 'POST' ? await request.clone().json().catch(() => undefined) : undefined;
    calls.push({ method: request.method, path, provider, body });
    answered.push(request.url);

    if (providersRoute) {
      if (script.providers === 'pending') return NEVER;
      if (script.providers === 'unavailable') return failure('server_error');
      return json(200, {
        providers: (script.providers ?? []).map((id) => ({ id, name: PROVIDER_NAMES[id], icon: id })),
      });
    }

    const connection = (id: OAuthProviderId, n: number) => ({
      id: n, provider: id, provider_display: PROVIDER_NAMES[id], provider_username: id === 'github' ? 'octo' : '', provider_email: 'octo@example.com',
      provider_avatar_url: 'https://example.com/octo.png', connected_at: '2026-12-01T09:00:00Z', last_login_at: '2026-12-01T09:00:00Z',
    });
    if (own === 'connections') return json(200, (script.connected ?? []).map((id, n) => connection(id, n + 1)));
    if (own === 'disconnect') return json(200, { message: 'Disconnected.' });
    if (action === 'link') {
      if (script.link && script.link !== 'ok') return failure(script.link);
      const state = mockOAuthState(provider!);
      return json(200, { authorization_url: `${PROVIDER_URLS[provider!]}?client_id=mock&state=${state}`, state });
    }
    if (action === 'link/complete') return script.linkComplete && script.linkComplete !== 'ok' ? failure(script.linkComplete) : json(200, connection(provider!, 9));

    if (action === 'authorize') {
      if (script.authorize === 'pending') return NEVER;
      if (script.authorize !== 'ok' && script.authorize) return failure(script.authorize);
      const state = mockOAuthState(provider!);
      return json(200, { authorization_url: `${PROVIDER_URLS[provider!]}?client_id=mock&state=${state}`, state });
    }

    if (script.callback === 'pending') return NEVER;
    if (script.callback !== 'ok' && script.callback) return failure(script.callback);
    return json(200, {
      requires_2fa: false,
      access: 'mock-access-token',
      refresh: 'mock-refresh-token',
      user: { id: 1, email: 'jane.cooper@example.com' },
      is_new_user: script.isNewUser ?? false,
      is_new_connection: false,
    });
  };

  const navigation = (window as unknown as { navigation?: NavigationLike }).navigation;
  const onNavigate = (event: NavigationEventLike) => {
    // `replaceState` and hash changes stay in the document; only a real page change is held back.
    if (event.destination.sameDocument) return;
    navigations.push(event.destination.url);
    if (event.cancelable) event.preventDefault();
  };
  navigation?.addEventListener('navigate', onNavigate);

  // The auth hooks log every failure they handle (`api:auth` tag), and the request
  // runtime logs every failed response (`[DjangoCFG:request] ... <url>: HTTP 4xx/5xx`).
  // A story that drives a failure on purpose would trip the console gate with the
  // very line that proves the flow ran, so while the mock is on those lines are
  // dropped: the auth tag, and request lines about a URL this mock answered.
  const restoreConsole = (['error', 'warn'] as const).map((method) => {
    const previous = console[method];
    console[method] = (...args: unknown[]) => {
      const line = args.map((a) => (typeof a === 'string' ? a : '')).join(' ');
      if (line.includes('api:auth')) return;
      if (line.includes('[DjangoCFG:request]') && answered.some((url) => line.includes(url))) return;
      previous.apply(console, args);
    };
    return () => {
      console[method] = previous;
    };
  });

  active = mock;
  return () => {
    for (const restore of restoreConsole) restore();
    navigation?.removeEventListener('navigate', onNavigate);
    globalThis.fetch = originalFetch;
    if (ownsOrigin) setApiOrigin(null);
    active = null;
  };
};

/**
 * A story `beforeEach`: fakes the OAuth endpoints with `script` and optionally
 * seeds this browser's storage.
 *
 * ```ts
 * beforeEach: oauthApiMock({ providers: ['google'] }),
 * ```
 */
export const oauthApiMock =
  (script: OAuthApiScript = {}, seed?: OAuthApiSeed) =>
  (): (() => void) => {
    if (seed) seedOAuthBrowser(seed);
    return install(script);
  };
