'use client';

import { useEffect, useRef } from 'react';
import { selectFullscreen } from '@videojs/core/dom';
import { usePlayer } from '@videojs/react';

import { isMarkedHistoryState, markedHistoryState, pinPage } from '../../../core/pseudoFullscreen';
import type { PseudoFullscreenState } from './feature';

/**
 * While the skin is pseudo-fullscreen (see `feature.ts`): the page is pinned (`<html>` marked, no scroll behind), Escape leaves, and so
 * does the system Back gesture, through one history entry of ours that is taken back again when leaving any other way. Rotation does not
 * end it (nothing listens to it; the CSS follows the viewport). Returns whether it is active, for the container's data attribute.
 */
export function usePseudoFullscreen(): boolean {
  const active = usePlayer((state) => (state as Partial<PseudoFullscreenState>).isPseudoFullscreen === true);
  const exit = usePlayer((state) => selectFullscreen(state)?.exitFullscreen);
  const exitRef = useRef(exit);
  exitRef.current = exit;

  useEffect(() => {
    if (!active) return;
    const leave = () => void exitRef.current?.();
    const unpin = pinPage(document);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') leave();
    };
    const onBack = () => {
      if (!isMarkedHistoryState(window.history.state)) leave();
    };
    window.history.pushState(markedHistoryState(window.history.state), '');
    document.addEventListener('keydown', onKey);
    window.addEventListener('popstate', onBack);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('popstate', onBack);
      unpin();
      // Left by the button, Escape or the double tap: drop our entry so Back means the page again. Left by Back: the entry is gone already.
      if (isMarkedHistoryState(window.history.state)) window.history.back();
    };
  }, [active]);

  return active;
}
