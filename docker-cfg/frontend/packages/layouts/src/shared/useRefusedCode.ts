'use client';

import { useEffect, useRef, type RefObject } from 'react';

/**
 * After a refused code: empties the field and puts the caret back into it, so the next code can be typed at once (one
 * from an authenticator lives 30 seconds). The field is disabled while the code is checked, which drops the focus.
 *
 * Give the returned ref to an element around the field. The message stays: clearing it is the caller's.
 */
export function useRefusedCode<T extends HTMLElement = HTMLDivElement>({ checking, error, clear }: {
  /** The code is being checked. */
  checking: boolean;
  error: string | null | undefined;
  clear: () => void;
}): RefObject<T | null> {
  const ref = useRef<T>(null);
  const last = useRef<{ checking: boolean; error: string | null | undefined }>({ checking: false, error: null });
  const clearRef = useRef(clear);
  clearRef.current = clear;

  useEffect(() => {
    const before = last.current;
    last.current = { checking, error };
    // A refusal that comes at once never renders as "checking": then the new message is the sign.
    if (checking || !error || !(before.checking || before.error !== error)) return;
    clearRef.current();
    ref.current?.querySelector('input')?.focus();
  }, [checking, error]);

  return ref;
}
