'use client';

// ============================================================================
// @djangocfg/payments — useSingleFlight (internal, not exported)
// ============================================================================
// One submit at a time. A disabled button is not a lock: between creating an
// intent and confirming it the status sits at `requires_payment` with `isBusy`
// false, so the button is live again and a second Enter would confirm the SAME
// intent twice. A ref flips synchronously, with no render in between.

import { useCallback, useRef } from 'react';

/** Wraps `run` so that a call made while the previous one is still going does nothing. */
export function useSingleFlight(run: () => Promise<void>): () => Promise<void> {
  const inFlight = useRef(false);

  return useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      await run();
    } finally {
      inFlight.current = false;
    }
  }, [run]);
}
