import { useEffect, useState } from "react";

/** A wait shorter than this is not counted aloud. */
export const ELAPSED_AFTER_MS = 5_000;

/**
 * Whole seconds since `since` (a `Date.now()`), or since this row mounted, and `null`
 * while under the threshold.
 *
 * Mount time is exact for the pending row rather than approximate: it is rendered only
 * while the turn is pending, so it mounts when the wait begins and unmounts on the
 * first part.
 *
 * The interval only runs when a counter was asked for: an unused indicator must not
 * tick once per second forever behind a background tab.
 */
export function useElapsedSeconds(enabled: boolean, afterMs: number, since?: number): number | null {
  const [mountedAt] = useState(() => Date.now());
  const start = since ?? mountedAt;
  const read = (): number | null => {
    const waited = Date.now() - start;
    return waited < afterMs ? null : Math.floor(waited / 1_000);
  };
  const [seconds, setSeconds] = useState(read);

  useEffect(() => {
    if (!enabled) return;
    const tick = (): void => {
      const waited = Date.now() - start;
      setSeconds(waited < afterMs ? null : Math.floor(waited / 1_000));
    };
    tick();
    const id = setInterval(tick, 1_000);
    return () => clearInterval(id);
  }, [enabled, afterMs, start]);

  return seconds;
}
