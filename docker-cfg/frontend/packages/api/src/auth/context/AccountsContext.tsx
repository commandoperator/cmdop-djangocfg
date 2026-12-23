/**
 * CfgAccounts Context
 *
 * Manages user authentication and profile operations using generated Orval
 * operations. React Query hooks remain available to UI consumers; this root
 * context uses direct operations so auth bootstrap does not depend on a
 * QueryClientProvider being mounted by the host app.
 *
 * Features:
 * - OTP-based authentication
 * - User profile management
 * - Avatar upload
 * - Profile updates
 * - principal-bound localStorage profile cache
 */

"use client";

import {
    ReactNode, useCallback, useContext, useMemo
} from 'react';

import {
    cfgAccountsProfileAvatarCreate,
    cfgAccountsProfilePartialUpdate,
    cfgAccountsProfileUpdateUpdate,
    cfgAccountsOtpRequestCreate,
    cfgAccountsOtpVerifyCreate,
    cfgAccountsTokenCreate,
    cfgAccountsTokenBlacklistCreate,
} from '../../_api/endpoints';
import { auth } from '../../runtime/auth';
import { secondFactorSession } from '../hooks/useTwoFactorChallenge';
import { authLogger } from '../utils/logger';

import type {
    User,
    CfgUserUpdateRequest,
    PatchedCfgUserUpdateRequest,
    OTPRequestRequest,
    OTPVerifyRequest,
    OTPRequestResponse,
    OTPVerifyResponse,
    PasswordLoginRequest,
    PasswordLoginResponse,
} from '../../_api/models';
import { authTrace } from '../trace';
import { sharedContext } from './sharedContext';
import { useAccountProfile } from './use-account-profile';

export type { PatchedCfgUserUpdateRequest, User, CfgUserUpdateRequest as UserProfileUpdateRequest };

// ─────────────────────────────────────────────────────────────────────────
// Context Type
// ─────────────────────────────────────────────────────────────────────────

export interface AccountsContextValue {
  /**
   * The signed-in user's profile. `undefined` on the server AND on the first client render (the
   * hydration render), so a server-rendered tree draws the same guest markup on both sides; the
   * cached profile is applied right after mount (see `isHydrated`).
   */
  profile?: User;
  /** `false` on the server and during the hydration render; `true` once the stored profile has been applied. */
  isHydrated: boolean;
  isLoadingProfile: boolean;
  profileError: Error | null;

  updateProfile: (data: CfgUserUpdateRequest) => Promise<User>;
  partialUpdateProfile: (data: PatchedCfgUserUpdateRequest) => Promise<User>;
  uploadAvatar: (avatar: File | Blob) => Promise<User>;
  refreshProfile: (options?: { callerId?: string; force?: boolean }) => Promise<User | undefined>;

  requestOTP: (data: OTPRequestRequest) => Promise<OTPRequestResponse>;
  verifyOTP: (data: OTPVerifyRequest) => Promise<OTPVerifyResponse>;
  loginWithPassword: (data: PasswordLoginRequest) => Promise<PasswordLoginResponse>;
  logout: () => void;
}

const AccountsContext = sharedContext<AccountsContextValue | undefined>('accounts', undefined);

interface AccountsProviderProps {
  children: ReactNode;
}

export function AccountsProvider({ children }: AccountsProviderProps) {
  const { profile, isHydrated, isLoadingProfile, profileError, refreshProfile, clearProfile } = useAccountProfile();

  // These five are `useCallback`ed because they are dependencies of the context
  // `useMemo` below. Rebuilt each render, they made that memo return a new object
  // every time — so every consumer of this root provider re-rendered on every
  // render of it, and the memo bought nothing. Direct generated operations are
  // stable module functions, so the context can keep this memo narrow.
  const updateProfile = useCallback(async (data: CfgUserUpdateRequest): Promise<User> => {
    const version = auth.getSnapshot().sessionVersion;
    await cfgAccountsProfileUpdateUpdate(data);
    if (version !== auth.getSnapshot().sessionVersion) throw new Error('Session changed while updating profile');
    const user = await refreshProfile({ callerId: 'updateProfile', force: true });
    if (!user) throw new Error('Profile is no longer available for this session');
    return user;
  }, [refreshProfile]);

  const partialUpdateProfile = useCallback(async (data: PatchedCfgUserUpdateRequest): Promise<User> => {
    const version = auth.getSnapshot().sessionVersion;
    await cfgAccountsProfilePartialUpdate(data);
    if (version !== auth.getSnapshot().sessionVersion) throw new Error('Session changed while updating profile');
    const user = await refreshProfile({ callerId: 'partialUpdateProfile', force: true });
    if (!user) throw new Error('Profile is no longer available for this session');
    return user;
  }, [refreshProfile]);

  const uploadAvatar = useCallback(async (avatar: File | Blob): Promise<User> => {
    const version = auth.getSnapshot().sessionVersion;
    await cfgAccountsProfileAvatarCreate({ avatar });
    if (version !== auth.getSnapshot().sessionVersion) throw new Error('Session changed while updating profile');
    const user = await refreshProfile({ callerId: 'uploadAvatar', force: true });
    if (!user) throw new Error('Profile is no longer available for this session');
    return user;
  }, [refreshProfile]);

  const requestOTP = useCallback(async (data: OTPRequestRequest): Promise<OTPRequestResponse> => {
    return cfgAccountsOtpRequestCreate(data);
  }, []);

  // OTP verify and password login return the SAME envelope by design, so both
  // settle it here — one 2FA branch, one token write, one profile refresh. A
  // second copy of this is a second session owner.
  const settleLoginEnvelope = useCallback(async (
    result: OTPVerifyResponse | PasswordLoginResponse,
    callerId: string,
  ): Promise<void> => {
    const secondFactor = secondFactorSession(result);
    if (secondFactor) {
      authLogger.info('A second factor is needed, session:', secondFactor);
      return;
    }

    if (result.access && result.refresh) {
      // The store owns the atomic token pair and notifies every session subscriber.
      authTrace('accounts.otp.session');
      auth.setSession({ access: result.access, refresh: result.refresh }, { newSession: true });
      try {
        await refreshProfile({ callerId, force: true });
      } catch (profileError) {
        authLogger.warn(`Profile refresh failed after ${callerId} (tokens are saved):`, profileError);
      }
    }
  }, [refreshProfile]);

  const verifyOTP = useCallback(async (data: OTPVerifyRequest): Promise<OTPVerifyResponse> => {
    const result = await cfgAccountsOtpVerifyCreate(data);
    await settleLoginEnvelope(result, 'verifyOTP');
    return result;
  }, [settleLoginEnvelope]);

  const loginWithPassword = useCallback(async (
    data: PasswordLoginRequest,
  ): Promise<PasswordLoginResponse> => {
    // Errors propagate from the generated transport. Nothing is written to the
    // session on a failure.
    const result = await cfgAccountsTokenCreate(data);
    await settleLoginEnvelope(result, 'loginWithPassword');
    return result;
  }, [settleLoginEnvelope]);

  const logout = useCallback(() => {
    // Best-effort server-side revocation: without blacklisting, a stolen
    // refresh token survives "logout" until it expires. Fire-and-forget —
    // local logout must never block on the network. `keepalive`: the caller
    // leaves the page at once, and the browser would cut a plain request.
    const refresh = auth.getRefreshToken();
    if (refresh) {
      cfgAccountsTokenBlacklistCreate({ refresh }, { keepalive: true }).catch(() => {
        authLogger.warn('Refresh-token blacklist failed (logged out locally anyway)');
      });
    }
    authTrace('accounts.logout');
    auth.clearSession();
    clearProfile();
  }, [clearProfile]);

  const value: AccountsContextValue = useMemo(() => ({
    profile,
    isHydrated,
    isLoadingProfile,
    profileError,
    updateProfile,
    partialUpdateProfile,
    uploadAvatar,
    refreshProfile,
    requestOTP,
    verifyOTP,
    loginWithPassword,
    logout,
  }), [
    profile,
    isHydrated,
    isLoadingProfile,
    profileError,
    updateProfile,
    partialUpdateProfile,
    uploadAvatar,
    refreshProfile,
    requestOTP,
    verifyOTP,
    loginWithPassword,
    logout,
  ]);

  return (
    <AccountsContext.Provider value={value}>
      {children}
    </AccountsContext.Provider>
  );
}

export function useAccountsContext(): AccountsContextValue {
  const context = useContext(AccountsContext);
  if (!context) {
    throw new Error('useAccountsContext must be used within AccountsProvider');
  }
  return context;
}
