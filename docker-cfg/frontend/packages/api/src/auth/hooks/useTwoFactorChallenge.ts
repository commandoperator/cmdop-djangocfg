'use client';

import { useSyncExternalStore } from 'react';

/** A pending login that needs one more step before tokens are issued. */
export interface TwoFactorChallenge {
  sessionId: string;
  /**
   * The project requires a second factor and this account has none: `sessionId` is a setup session, and the step is to
   * set the factor up. Filled in by `beginTwoFactorChallenge`.
   */
  setup?: boolean;
}

/** What every sign-in answer (email code, password, provider) says about the second factor. */
interface SignInAnswer {
  requires_2fa?: boolean;
  session_id?: string | null;
  requires_2fa_setup?: boolean;
  setup_session_id?: string | null;
  /** The account was made in this sign-in. */
  is_new_user?: boolean;
}

// A sign-in form passes on only the session id, so the kind of session is remembered here.
const setupSessions = new Set<string>();
// The step that ends the sign-in does not know any more that the account is new.
const newAccounts = new Set<string>();

/** Was the account made in the sign-in that this step ends? True once. */
export const takeNewAccount = (sessionId: string | undefined): boolean =>
  sessionId !== undefined && newAccounts.delete(sessionId);

/** The session id of the step a sign-in still needs, or null when it is finished. */
export const secondFactorSession = (answer: SignInAnswer): string | null => {
  const setup = answer.requires_2fa_setup ? answer.setup_session_id : null;
  if (setup) setupSessions.add(setup);
  const session = setup || (answer.requires_2fa && answer.session_id) || null;
  if (session && answer.is_new_user) newAccounts.add(session);
  return session;
};

// Module-scoped on purpose: one sign-in is in flight per page, and the sign-in
// form and the challenge dialog share it without either importing the other.
let current: TwoFactorChallenge | null = null;
const listeners = new Set<() => void>();

const set = (next: TwoFactorChallenge | null): void => {
  current = next;
  for (const listener of [...listeners]) listener();
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Called by whichever step still needs the second factor (OTP, password, OAuth callback). */
export const beginTwoFactorChallenge = (challenge: TwoFactorChallenge): void =>
  set(setupSessions.has(challenge.sessionId) ? { ...challenge, setup: true } : challenge);

/** Called when the challenge is verified or abandoned. */
export const endTwoFactorChallenge = (): void => set(null);

/** A departing prompt must never cancel a newer login. */
export const dismissOwnedTwoFactorChallenge = (sessionId: string): void => {
  if (current?.sessionId === sessionId) set(null);
};

/** The pending challenge, or null. */
export const useTwoFactorChallenge = (): TwoFactorChallenge | null =>
  useSyncExternalStore(subscribe, () => current, () => null);
