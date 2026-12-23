'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { X } from 'lucide-react';

import { cfgStorage } from '@djangocfg/api/storage';

import { useChatStore } from '../../../chat/store';
import { useAssistantCopy } from '../../../i18n/assistant';
import { useAssistantAccess, useSignIn } from './assistant-auth-gate';

export interface GuestInviteOptions {
  /** How many answers a guest gets before the line appears. Default 3. */
  after?: number;
  /** What signing in gives on this site ("Sign in to save cars and get price alerts."). Absent: "Sign in to keep this conversation." */
  text?: string;
  /** Your own sign-in (a dialog over the page). Absent: the auth page of django-cfg, which comes back here. */
  onSignIn?: () => void;
}

const KEY = cfgStorage.key('chat', 'invite', 'dismissed');
/** After "Not now" the line stays away this long. */
const QUIET_MS = 30 * 24 * 3600 * 1000;

const dismissedLately = () => {
  const at = Number(cfgStorage.read(KEY, 'local'));
  return Number.isFinite(at) && at > 0 && Date.now() - at < QUIET_MS;
};

/** Finished answers in the open conversation, those of before a reload included. */
function useAnswers(): number {
  const store = useChatStore();
  const count = useCallback(() => {
    const { ids, byId } = store.getState().transcript;
    return ids.reduce((sum, id) => (byId[id]?.role === 'assistant' && byId[id]?.status.state === 'complete' ? sum + 1 : sum), 0);
  }, [store]);
  return useSyncExternalStore(store.subscribe, count, () => 0);
}

/**
 * A guest who has had a few answers is told once, above the field, that signing in keeps the conversation. It never stands in the way of
 * an answer or of the next question, a signed-in reader never sees it, and after × it is quiet for a month.
 */
export function GuestInvite({ after = 3, text, onSignIn }: GuestInviteOptions) {
  const copy = useAssistantCopy();
  const guest = useAssistantAccess() === 'guest';
  const signIn = useSignIn(onSignIn);
  const answers = useAnswers();
  // Read after mounting: the server and the first client render draw nothing.
  const [quiet, setQuiet] = useState(true);
  useEffect(() => setQuiet(dismissedLately()), []);
  if (!guest || quiet || answers < Math.max(1, after)) return null;
  const later = () => {
    cfgStorage.write(KEY, String(Date.now()), 'local');
    setQuiet(true);
  };
  return (
    <div role="status" className="assistant-guest-invite flex min-w-0 items-center gap-2 px-4 pb-2 text-xs text-muted-foreground">
      <span className="min-w-0 flex-1">{text ?? copy.guestInvite}</span>
      <span className="assistant-page-chip shrink-0">
        <button type="button" className="assistant-page-chip-action" onClick={signIn}>{copy.signIn}</button>
        <button type="button" className="assistant-page-chip-close" aria-label={copy.guestInviteLater} title={copy.guestInviteLater} onClick={later}>
          <X aria-hidden className="size-3" />
        </button>
      </span>
    </div>
  );
}
