'use client';

import { FileText, MessageCircleQuestion, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useReducer, useState } from 'react';

import { useLocationProperty } from '@djangocfg/ui-core/hooks';

import { pageShareOf, type ChatAdapter } from '../../../chat/core';
import { useAssistantCopy } from '../../../i18n/assistant';

const pathNow = () => window.location.pathname;
const noPath = () => '';

/**
 * The page the assistant sees, as a chip above the composer: the page's icon and its name (the subject it declares, its
 * heading or its title), and × to stop sharing this page. Muted, the chip says so and offers Share. It reads the same rule
 * the adapter sends with (`pageShareOf`), follows client-side navigation, and draws nothing on the server, on the first
 * client render, for a host's own adapter, or when nothing would be sent. A thing the person asked about by a button
 * (`askAssistant({ subject })`) stands there instead of the page; its × ends it.
 */
export function PagePlaque({ adapter }: { adapter: ChatAdapter }) {
  const share = pageShareOf(adapter);
  const copy = useAssistantCopy();
  const path = useLocationProperty(pathNow, noPath);
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => share?.subscribe(refresh), [share]);
  // Suspense hides the page together with the chat and shows both again: the heading was out of sight when it was last read. Only layout effects run then.
  useLayoutEffect(refresh, [refresh]);
  // A client-side navigation changes the path before the new page's title and heading are in: read again as they land.
  useEffect(() => {
    if (!share) return;
    const timers = [0, 250, 1000].map((ms) => window.setTimeout(refresh, ms));
    const observer = new MutationObserver(refresh);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      observer.disconnect();
    };
  }, [share, path]);
  if (!mounted || !share) return null;
  const state = share.read();
  if (!state) return null;
  const asked = state.kind === 'shared' && state.asked === true;
  const stop = asked ? copy.stopAskingAbout : copy.stopSharingPage;
  return (
    <div className="assistant-page-plaque flex min-w-0 px-4 pb-2">
      {state.kind === 'muted' ? (
        <div className="assistant-page-chip" data-muted="true">
          <span className="truncate">{copy.pageNotShared}</span>
          <button type="button" className="assistant-page-chip-action" onClick={() => share.setMuted(false)}>
            {copy.sharePage}
          </button>
        </div>
      ) : (
        <div className="assistant-page-chip" title={asked ? state.label : `${copy.pageShared}: ${state.label}`}>
          {asked ? <MessageCircleQuestion aria-hidden className="size-3.5 shrink-0" /> : state.icon ? <img src={state.icon} alt="" aria-hidden className="size-3.5 shrink-0 rounded-sm" /> : <FileText aria-hidden className="size-3.5 shrink-0" />}
          <span className="sr-only">{asked ? copy.askAbout : copy.pageShared}: </span>
          <span className="truncate">{state.label}</span>
          <button type="button" className="assistant-page-chip-close" aria-label={stop} title={stop} onClick={() => share.setMuted(true)}>
            <X aria-hidden className="size-3" />
          </button>
        </div>
      )}
    </div>
  );
}
