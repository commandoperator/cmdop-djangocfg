'use client';

import { useEffect, useState } from 'react';

import { SETUP_CODE_LIVES_MS } from './setupCode';

/** Whether the ten minutes of a line made at `at` are over. A computer that slept stops the timer, so coming back looks at the clock too. */
export function useOver(at: number | null): boolean {
  const [ended, setEnded] = useState<number | null>(null);
  useEffect(() => {
    if (at === null) return;
    const end = () => setEnded(at);
    const look = () => {
      if (Date.now() - at >= SETUP_CODE_LIVES_MS) end();
    };
    const timer = setTimeout(end, at + SETUP_CODE_LIVES_MS - Date.now());
    window.addEventListener('focus', look);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', look);
    };
  }, [at]);
  return at !== null && ended === at;
}
