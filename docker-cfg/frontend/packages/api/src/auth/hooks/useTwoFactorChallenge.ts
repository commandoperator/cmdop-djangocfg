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
}

// A sign-in form passes on only the session id, so the kind of session is remembered here.
const setupSessions = new Set<string>();

/** The session id of the step a sign-in still needs, or null when it is finished. */
export const secondFactorSession = (answer: SignInAnswer): string | null => {
  if (answer.requires_2fa_setup && answer.setup_session_id) {
    setupSessions.add(answer.setup_session_id);
    return answer.setup_session_id;
  }
  return answer.requires_2fa && answer.session_id ? answer.session_id : null;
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
