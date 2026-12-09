'use client';

import { useEffect, useRef } from 'react';
import { dialogStore, hasAuthDialog } from '@djangocfg/ui-core/lib/dialog-service';

import { closeGuestChat } from '../../../chat/store/guest-access';

import type { ChatHttpError } from '../../wire/transport';
import { claimVisitorThread, type ClaimConfig } from './visitor';

/**
 * `useSession({ onRejected })` for a public chat: on `sign_in_required` (the visitor used up anonymous chat) close guest chat for this tab (a frame given
 * `guestAccess` then shows its sign-in view) and ask for sign-in: by default the layouts `AuthDialog` (`dialogStore.openAuth`) when one is mounted, else
 * nothing more (the sign-in view has the button). A host with its own sign-in passes `open` (a router push to its page). The conversation is kept:
 * after sign-in `useVisitorClaim` moves it to the account.
 */
export function signInOnRefusal(
  open: (message?: string) => unknown = (message) => {
    if (hasAuthDialog()) void dialogStore.getState().openAuth(message ? { message } : undefined);
  },
  message?: string,
) {
  return (error: ChatHttpError) => {
    if (error.code !== 'sign_in_required') return;
    closeGuestChat(error.detail ?? null);
    void open(message);
  };
}

/**
 * Once the reader is signed in, in the tab that chatted anonymously: claim the open conversation (once) and hand its id to `onClaimed` (make it the
 * remembered session). Nothing to claim, or a refusal: `onClaimed(null)` and a new chat, never an error on screen.
 */
export function useVisitorClaim({ signedIn, onClaimed, ...config }: ClaimConfig & { signedIn: boolean; onClaimed: (threadId: string | null) => void }): void {
  const done = useRef(false);
  const latest = useRef({ config, onClaimed });
  latest.current = { config, onClaimed };
  useEffect(() => {
    if (!signedIn || done.current) return;
    if (!latest.current.config.store.token()) return;
    done.current = true;
    void claimVisitorThread(latest.current.config).then((id) => latest.current.onClaimed(id));
  }, [signedIn]);
}
