'use client';

import { useEffect } from 'react';

import { SETUP_CODE_LIVES_MS } from '../setup/setupCode';

export const ASK_EVERY_MS = 15_000;

/**
 * Asks for the list again when it may have changed elsewhere: as the person comes back to the window, and gently while
 * the copied line can still connect an agent. Never without a reason, and never for a page that nobody sees.
 */
export function useFreshList(refresh: () => Promise<void>, enabled: boolean, pressedAt: number | null) {
  useEffect(() => {
    if (!enabled) return;
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [enabled, refresh]);

  useEffect(() => {
    if (!enabled || pressedAt === null) return;
    const timer = setInterval(() => {
      // Once more after the end, for an agent that connected in the last seconds.
      if (Date.now() - pressedAt > SETUP_CODE_LIVES_MS) clearInterval(timer);
      if (document.visibilityState === 'visible') void refresh();
    }, ASK_EVERY_MS);
    return () => clearInterval(timer);
  }, [enabled, pressedAt, refresh]);
}
