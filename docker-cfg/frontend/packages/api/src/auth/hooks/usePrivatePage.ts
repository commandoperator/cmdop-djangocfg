'use client';

import { useEffect } from 'react';

/** Pages on screen that need a sign-in. On `globalThis`: a bundle may hold several copies of this package. */
const KEY = Symbol.for('djangocfg.api.private-pages');
type Registry = { [KEY]?: number };

/** Whether something on screen needs a sign-in, so that an ended session has to lead to the sign-in page. */
export function isPrivatePage(): boolean {
  return ((globalThis as Registry)[KEY] ?? 0) > 0;
}

/**
 * Says that what is on screen needs a sign-in. When the session ends here, the person goes to the sign-in page;
 * on every other page the session ends quietly and the page stays.
 *
 * `PrivateLayout` calls it. Call it in a private page or layout of your own that does not use it. It protects nothing
 * and sends nobody anywhere by itself: it only answers what to do when a session ends.
 */
export function usePrivatePage(active = true): void {
  useEffect(() => {
    if (!active) return;
    const registry = globalThis as Registry;
    registry[KEY] = (registry[KEY] ?? 0) + 1;
    return () => {
      registry[KEY] = Math.max(0, (registry[KEY] ?? 0) - 1);
    };
  }, [active]);
}
