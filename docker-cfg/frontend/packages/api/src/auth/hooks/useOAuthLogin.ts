'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  cfgAccountsOauthGithubAuthorizeCreate,
  cfgAccountsOauthGithubCallbackCreate,
  cfgAccountsOauthGithubLinkCompleteCreate,
  cfgAccountsOauthGithubLinkCreate,
  cfgAccountsOauthGoogleAuthorizeCreate,
  cfgAccountsOauthGoogleCallbackCreate,
  cfgAccountsOauthGoogleLinkCompleteCreate,
  cfgAccountsOauthGoogleLinkCreate,
} from '../../_api/endpoints';
import type {
  OAuthAuthorizeRequestRequest,
  OAuthAuthorizeResponse,
  OAuthCallbackRequestRequest,
  OAuthConnection,
  OAuthLinkCompleteRequestRequest,
  OAuthLinkStartRequestRequest,
  OAuthTokenResponse,
} from '../../_api/models';
import { auth } from '../../runtime/auth';
import { CFG_KEYS, cfgStorage } from '../../runtime/keys';
import { announceSignIn, Analytics, AnalyticsCategory, AnalyticsEvent } from '../utils/analytics';
import { authLogger } from '../utils/logger';
import { type OAuthFailureCode, type OAuthProviderId, readOAuthFailure } from '../utils/oauthErrors';
import { forgetOAuthOffer, rememberOAuthOffer } from '../utils/oauthOffer';
import { useAfterSignIn } from './useAfterSignIn';
import { useCfgRouter } from './useCfgRouter';
import { authTrace } from '../trace';
import { admitOAuthResponse } from './oauthAdmission';

/**
 * The user payload as the OAuth endpoint declares it.
 *
 * Derived from the generated response rather than restated, so a schema change
 * reaches callers through `make generate` instead of drifting silently.
 */
export type OAuthUser = NonNullable<OAuthTokenResponse['user']>;

interface OAuthAdapter {
  authorize: (body: OAuthAuthorizeRequestRequest) => Promise<OAuthAuthorizeResponse>;
  callback: (body: OAuthCallbackRequestRequest) => Promise<OAuthTokenResponse>;
  link: (body: OAuthLinkStartRequestRequest) => Promise<OAuthAuthorizeResponse>;
  linkComplete: (body: OAuthLinkCompleteRequestRequest) => Promise<OAuthConnection>;
}

/**
 * One entry per provider the backend can offer. Keyed by the generated enum:
 * when the backend adds a provider, this stops compiling until it is wired.
 */
const ADAPTERS: Record<OAuthProviderId, OAuthAdapter> = {
  github: {
    authorize: async (body) =>
      cfgAccountsOauthGithubAuthorizeCreate(body),
    callback: async (body) =>
      cfgAccountsOauthGithubCallbackCreate(body),
    link: async (body) => cfgAccountsOauthGithubLinkCreate(body),
    linkComplete: async (body) => cfgAccountsOauthGithubLinkCompleteCreate(body),
  },
  google: {
    authorize: async (body) =>
      cfgAccountsOauthGoogleAuthorizeCreate(body),
    callback: async (body) =>
      cfgAccountsOauthGoogleCallbackCreate(body),
    link: async (body) => cfgAccountsOauthGoogleLinkCreate(body),
    linkComplete: async (body) => cfgAccountsOauthGoogleLinkCompleteCreate(body),
  },
};

/** Provider ids this client can run, in the order the adapters are declared. */
export const OAUTH_PROVIDER_IDS = Object.keys(ADAPTERS) as OAuthProviderId[];

export const isOAuthProviderId = (value: unknown): value is OAuthProviderId =>
  typeof value === 'string' && Object.hasOwn(ADAPTERS, value);

const STATE_KEY = CFG_KEYS.oauthState.key;
const PROVIDER_KEY = CFG_KEYS.oauthProvider.key;

const LINK_RETURN_KEY = CFG_KEYS.oauthLinkReturn.key;
/** Stands where a path would: the link began on the sign-in page, which shows its end and then goes on to the page the person wanted. */
const SIGN_IN_PAGE = 'sign-in';

/**
 * Connect `provider` to the signed-in account: the server checks the second factor
 * (`code`, the authenticator's current code when the account has one), then the
 * browser leaves for the provider. The session is kept; on return `/auth` finishes
 * the link and comes back here. Throws the API error (e.g. `second_factor_required`).
 * `fromSignIn`: it began on the sign-in page, whose `onLinked` gets the end; the page the person was going to stays saved.
 */
export const startOAuthLink = async (provider: OAuthProviderId, code = '', { fromSignIn = false }: { fromSignIn?: boolean } = {}): Promise<void> => {
  const response = await ADAPTERS[provider].link({ code });
  if (!response.authorization_url || !response.state) throw new Error('Failed to get authorization URL');
  const { pathname, search, hash } = window.location;
  cfgStorage.write(STATE_KEY, response.state);
  cfgStorage.write(PROVIDER_KEY, provider);
  cfgStorage.write(LINK_RETURN_KEY, fromSignIn ? SIGN_IN_PAGE : pathname + search + hash);
  forgetOAuthOffer();
  window.location.href = response.authorization_url;
};

/**
 * Where a link that ended without an exchange (Cancel at the provider) goes back to: a path, `sign-in` for one that began there, `null` when the
 * attempt was no link. Read it before `clearOAuthAttempt`.
 */
export const readOAuthLinkReturn = (): string | null => cfgStorage.read(LINK_RETURN_KEY);
export const isSignInPage = (linkReturn: string): boolean => linkReturn === SIGN_IN_PAGE;

/** Forget the stored state: the attempt is over without an exchange (Cancel, a provider error). */
export const clearOAuthAttempt = (): void => {
  cfgStorage.remove(LINK_RETURN_KEY);
  cfgStorage.remove(STATE_KEY);
  cfgStorage.remove(PROVIDER_KEY);
};

export interface UseOAuthLoginOptions {
  sourceUrl?: string;
  /** The endpoint types `user` as a free-form object; narrow it at the call site. */
  onSuccess?: (user: OAuthUser, isNewUser: boolean, provider: OAuthProviderId) => void;
  /**
   * `message` is server prose or an English fallback; `code` lets the caller choose its own copy. `email` comes only
   * with a refusal of the address (`registration_closed`, `link_not_allowed`): the one the provider proved, to show to this person.
   */
  onError?: (message: string, code?: OAuthFailureCode, email?: string) => void;
  /** A link that began on the sign-in page has ended: connected, or refused with a reason. */
  onLinked?: (end: { provider: OAuthProviderId; connection?: OAuthConnection; code?: OAuthFailureCode; message?: string }) => void;
  /** Called when 2FA is required instead of a session. */
  onRequires2FA?: (sessionId: string, shouldPrompt2FA: boolean) => void;
  redirectUrl?: string;
  /** Skip the automatic redirect after success (the caller navigates). */
  skipRedirect?: boolean;
}

export interface UseOAuthLoginReturn {
  /** True from the click until the page leaves (start) or the exchange settles (complete). */
  isLoading: boolean;
  /** The provider whose flow is in flight; disable the other buttons, show progress on this one. */
  loadingProvider: OAuthProviderId | null;
  error: string | null;
  errorCode: OAuthFailureCode | null;
  /** Redirects the tab to the provider. Resolves only if it failed to start. `selectAccount`: it asks which account to use. */
  start: (provider: OAuthProviderId, options?: { selectAccount?: boolean }) => Promise<void>;
  /** Exchanges the `code` the provider returned. The stored `state` must match; there is no unchecked path. */
  complete: (provider: OAuthProviderId, code: string, state: string) => Promise<void>;
}

/**
 * Sign in with a third-party provider: one hook for every provider.
 *
 * Flow, full page in the same tab so the saved return URL survives:
 * `start(provider)` stores the server's `state`, then navigates to the provider.
 * The provider returns to `/auth?provider=<id>&code&state`; `complete(...)`
 * verifies that `state` against the stored one (login CSRF defence), exchanges
 * the code and writes the session.
 */
export const useOAuthLogin = (options: UseOAuthLoginOptions = {}): UseOAuthLoginReturn => {
  const router = useCfgRouter();
  const goAfterSignIn = useAfterSignIn();

  const optionsRef = useRef(options);
  optionsRef.current = options;
  const routerRef = useRef(router);
  routerRef.current = router;

  const [loadingProvider, setLoadingProvider] = useState<OAuthProviderId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<OAuthFailureCode | null>(null);

  // Coming back with the back button restores this page from the bfcache with
  // the spinner still on; the provider page was left, so the flow is over.
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setLoadingProvider(null);
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  const fail = useCallback((provider: OAuthProviderId, message: string, code?: OAuthFailureCode, email?: string) => {
    setError(message);
    setErrorCode(code ?? null);
    setLoadingProvider(null);
    optionsRef.current.onError?.(message, code, email);
    Analytics.event(AnalyticsEvent.AUTH_OAUTH_FAIL, {
      category: AnalyticsCategory.AUTH,
      label: provider,
    });
  }, []);

  const start = useCallback(async (provider: OAuthProviderId, { selectAccount = false }: { selectAccount?: boolean } = {}) => {
    setLoadingProvider(provider);
    setError(null);
    setErrorCode(null);
    // Match the OTP flow: a new login must not leave an older persistent
    // session available after this browser is intentionally made session-only.
    authTrace('oauth.start');
    auth.clearSession();

    try {
      Analytics.event(AnalyticsEvent.AUTH_OAUTH_START, {
        category: AnalyticsCategory.AUTH,
        label: provider,
      });

      // No `redirect_uri`: the server derives it from the request origin.
      const sourceUrl = optionsRef.current.sourceUrl || window.location.href;
      const response = await ADAPTERS[provider].authorize({ source_url: sourceUrl, select_account: selectAccount });
      if (!response.authorization_url || !response.state) {
        throw new Error('Failed to get authorization URL');
      }

      cfgStorage.write(STATE_KEY, response.state);
      cfgStorage.write(PROVIDER_KEY, provider);
      authLogger.info(`Redirecting to ${provider}...`);
      // Loading stays on: the tab is leaving.
      window.location.href = response.authorization_url;
    } catch (err) {
      authLogger.error(`${provider} OAuth start error:`, err);
      const failure = readOAuthFailure(err, 'Failed to start authentication');
      fail(provider, failure.message, failure.code);
    }
  }, [fail]);

  const complete = useCallback(async (provider: OAuthProviderId, code: string, state: string) => {
    setLoadingProvider(provider);
    setError(null);
    setErrorCode(null);

    // The stored state is the proof that THIS browser started the flow. A
    // missing one is as wrong as a different one: an attacker's link carries a
    // valid code and state for the attacker's account. Spent before any await.
    const storedState = cfgStorage.read(STATE_KEY);
    const storedProvider = cfgStorage.read(PROVIDER_KEY);
    const linkReturn = cfgStorage.read(LINK_RETURN_KEY);
    clearOAuthAttempt();
    if (!storedState || storedState !== state || (storedProvider && storedProvider !== provider)) {
      authLogger.warn(`${provider} OAuth callback rejected: state does not match this browser`);
      fail(provider, 'Invalid sign-in attempt. Please try again.', 'invalid_state');
      return;
    }

    if (linkReturn) {
      // An explicit link started in settings: no new session, back to where it began.
      try {
        const connection = await ADAPTERS[provider].linkComplete({ code, state });
        authLogger.info(`${provider} connected to the signed-in account`);
        if (isSignInPage(linkReturn)) {
          setLoadingProvider(null);
          optionsRef.current.onLinked?.({ provider, connection });
          return;
        }
        routerRef.current.hardPush(linkReturn);
      } catch (err) {
        authLogger.error(`${provider} OAuth link error:`, err);
        const failure = readOAuthFailure(err, 'Could not connect the account');
        if (isSignInPage(linkReturn)) {
          setLoadingProvider(null);
          optionsRef.current.onLinked?.({ provider, code: failure.code, message: failure.message });
          return;
        }
        // Back to the settings page in every case; it shows why.
        cfgStorage.write(CFG_KEYS.oauthLinkError.key, JSON.stringify(failure));
        setLoadingProvider(null);
        routerRef.current.hardPush(linkReturn);
      }
      return;
    }

    try {
      const response = await ADAPTERS[provider].callback({ code, state });

      const secondFactor = admitOAuthResponse(response);
      if (secondFactor) {
        optionsRef.current.onRequires2FA?.(secondFactor, response.should_prompt_2fa || false);
        setLoadingProvider(null);
        return;
      }

      announceSignIn(provider, response.is_new_user);
      if (response.user?.id) {
        Analytics.setUser(String(response.user.id));
      }
      if (response.user) {
        optionsRef.current.onSuccess?.(response.user, response.is_new_user || false, provider);
      }

      setLoadingProvider(null);
      if (!optionsRef.current.skipRedirect) {
        // Full reload so every React context reinitialises with the new session.
        goAfterSignIn(optionsRef.current.redirectUrl);
      }
    } catch (err) {
      authLogger.error(`${provider} OAuth callback error:`, err);
      const failure = readOAuthFailure(err, 'Authentication failed');
      // There is an account, and this provider is not connected to it: offered once they are in.
      if (failure.code === 'link_not_allowed') rememberOAuthOffer(provider);
      fail(provider, failure.message, failure.code, failure.email);
    }
  }, [fail, goAfterSignIn]);

  return {
    isLoading: loadingProvider !== null,
    loadingProvider,
    error,
    errorCode,
    start,
    complete,
  };
};
