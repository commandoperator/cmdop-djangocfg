'use client';

import { useCallback, useContext, useRef } from 'react';

import type { AuthContextType } from '../context/types';
import { sharedContext } from '../context/sharedContext';
import { consumeSavedRedirect } from './useAuthRedirect';
import { useCfgRouter } from './useCfgRouter';

// The same object `AuthContext.tsx` provides; read here directly because that module imports the hooks.
const AuthContext = sharedContext<AuthContextType | undefined>('auth', undefined);

/**
 * The one way off a finished sign-in: a full page load of the page the person was on their way to, else what
 * `routes.afterSignIn` chooses for them, else `redirectUrl`, else `routes.defaultCallback`. Every sign-in method ends
 * with it, so a project sets its landing page once.
 */
export function useAfterSignIn(): (redirectUrl?: string) => void {
  const context = useContext(AuthContext);
  const router = useCfgRouter();
  const now = useRef({ context, router });
  now.current = { context, router };
  return useCallback((redirectUrl?: string) => {
    const { context: auth, router: current } = now.current;
    if (auth?.goAfterSignIn) void auth.goAfterSignIn(redirectUrl);
    else current.hardPush(consumeSavedRedirect() || redirectUrl || auth?.routes?.defaultCallback || '/private');
  }, []);
}
