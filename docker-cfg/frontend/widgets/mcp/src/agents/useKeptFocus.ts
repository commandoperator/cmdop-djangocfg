'use client';

import { useLayoutEffect, useRef, type FocusEvent, type RefObject } from 'react';

/**
 * Focus inside a box whose parts move and go. An element that was moved gets it back; when the element is gone (the
 * last program was ended with its own button), `fallback` takes it. A person who went elsewhere is left alone.
 */
export function useKeptFocus(fallback: RefObject<HTMLElement | null>) {
  const had = useRef<HTMLElement | null>(null);

  // After every change: React reports no blur for what it moves or removes itself.
  useLayoutEffect(() => {
    if (!had.current || (document.activeElement && document.activeElement !== document.body)) return;
    (had.current.isConnected ? had.current : fallback.current)?.focus({ preventScroll: true });
  });

  return {
    onFocus: (event: FocusEvent<HTMLElement>) => {
      had.current = event.target;
    },
    onBlur: () => {
      had.current = null;
    },
  };
}
