'use client';

import { useCallback, useSyncExternalStore } from 'react';

import { auth } from '../../runtime/auth';
import { readTimezonePreference, writeTimezonePreference } from '../../runtime/keys';

/**
 * Time zone preference. The choice lives on the device (localStorage) and is
 * pushed into the generated auth store, which sends it as `X-Timezone` on every
 * request; Django's TimezoneMiddleware then activates it and mirrors it onto
 * the profile. `null` = automatic (follow the browser).
 */
const listeners = new Set<() => void>();

function write(timezone: string | null): void {
  writeTimezonePreference(timezone);
  auth.setTimezone(timezone);
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export interface UseTimezoneReturn {
  /** Zone in effect: the explicit choice, else the browser's. `null` only where Intl cannot tell. */
  timezone: string | null;
  /** The explicit choice; `null` = automatic. Feed this to `TimezoneSelect`. */
  preference: string | null;
  isAuto: boolean;
  /** Pick a zone, or `null` for automatic. */
  setTimezone: (timezone: string | null) => void;
}

export function useTimezone(): UseTimezoneReturn {
  const preference = useSyncExternalStore(subscribe, readTimezonePreference, () => null);
  const setTimezone = useCallback((tz: string | null) => write(tz), []);
  return {
    timezone: preference ?? auth.getTimezone(),
    preference,
    isAuto: preference === null,
    setTimezone,
  };
}
