'use client';

import { useCallback, useEffect, useState } from 'react';

import { cfgAccountsOauthConnectionsList, cfgAccountsOauthDisconnectCreate } from '../../_api/endpoints';
import type { OAuthConnection } from '../../_api/models';
import { CFG_KEYS, cfgStorage } from '../../runtime/keys';
import { authLogger } from '../utils/logger';
import { type OAuthFailureCode, type OAuthProviderId, readOAuthFailure } from '../utils/oauthErrors';
import { startOAuthLink } from './useOAuthLogin';

export interface UseOAuthConnectionsReturn {
  /** The signed-in account's connected sign-in methods; empty until loaded. */
  connections: OAuthConnection[];
  isLoading: boolean;
  /** The last failure's API code (`second_factor_required`, `already_linked`, ...) and text. */
  errorCode: OAuthFailureCode | null;
  error: string | null;
  /** Leaves the page for the provider on success; resolves false when the server refused. */
  connect: (provider: OAuthProviderId, code?: string, options?: { fromSignIn?: boolean }) => Promise<boolean>;
  disconnect: (provider: OAuthProviderId) => Promise<boolean>;
  refresh: () => Promise<void>;
  clearError: () => void;
}

/** Sign-in methods connected to the signed-in account: list, connect (second factor first), disconnect. */
export const useOAuthConnections = (): UseOAuthConnectionsReturn => {
  const [connections, setConnections] = useState<OAuthConnection[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<OAuthFailureCode | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setConnections(await cfgAccountsOauthConnectionsList());
    } catch (err) {
      authLogger.warn('OAuth connections unavailable', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  // A link that failed on the way back (`already_linked`, an expired state) left its reason here.
  useEffect(() => {
    const raw = cfgStorage.read(CFG_KEYS.oauthLinkError.key);
    if (!raw) return;
    cfgStorage.remove(CFG_KEYS.oauthLinkError.key);
    try {
      const failure = JSON.parse(raw) as { message?: string; code?: OAuthFailureCode };
      setError(failure.message ?? null);
      setErrorCode(failure.code ?? null);
    } catch {
      // Unreadable: nothing to show.
    }
  }, []);

  const fail = (err: unknown, fallback: string) => {
    const failure = readOAuthFailure(err, fallback);
    setError(failure.message);
    setErrorCode(failure.code ?? null);
    return false;
  };

  const connect = useCallback(async (provider: OAuthProviderId, code = '', options?: { fromSignIn?: boolean }) => {
    setError(null);
    setErrorCode(null);
    try {
      await startOAuthLink(provider, code, options);
      return true;
    } catch (err) {
      return fail(err, 'Could not start connecting the account');
    }
  }, []);

  const disconnect = useCallback(async (provider: OAuthProviderId) => {
    setError(null);
    setErrorCode(null);
    try {
      await cfgAccountsOauthDisconnectCreate({ provider });
      await refresh();
      return true;
    } catch (err) {
      return fail(err, 'Could not disconnect the account');
    }
  }, [refresh]);

  const clearError = useCallback(() => { setError(null); setErrorCode(null); }, []);

  return { connections, isLoading, errorCode, error, connect, disconnect, refresh, clearError };
};
