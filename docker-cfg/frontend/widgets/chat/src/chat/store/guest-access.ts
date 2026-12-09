import { useEffect, useRef, useSyncExternalStore } from 'react';

import { sharedSlot } from '../core/conversation/shared-state';

/** Whether anonymous chat is closed for this tab: the visitors' budget of the day is spent, or this visitor hit a cap. Kept in memory only (the budget resets at 00:00 UTC). */
export interface GuestAccess {
  closed: boolean;
  /** The server's reason (`visitor_budget`, `ip`, a cap's detail), or null. */
  reason: string | null;
}

/** Where the public chat is mounted and this tab's visitor token: the fields of the visitor connection (`VisitorConfig`) that the check needs. */
export interface GuestAccessConfig {
  /** API origin, no trailing slash. */
  baseUrl: string;
  /** Where the chat is mounted, e.g. `/cfg/chat` (no trailing slash). */
  mount: string;
  /** The tab's visitor token, sent so the server can count this visitor's own cap. */
  store: { token: () => string | null };
  /** `false` when the kit was mounted with `trailing_slash=False`. Default `true`. */
  trailingSlash?: boolean;
  contextHeaders?: () => Record<string, string>;
  fetch?: typeof fetch;
}

const OPEN: GuestAccess = { closed: false, reason: null };

// One per page, even when the page loads this code twice (built `dist` and sources).
const slot = sharedSlot('guest-access', () => ({ value: OPEN, listeners: new Set<() => void>() }));

function put(value: GuestAccess): void {
  if (slot.value.closed === value.closed && slot.value.reason === value.reason) return;
  slot.value = value;
  slot.listeners.forEach((listener) => listener());
}

/** Close anonymous chat for this tab (a `sign_in_required` refusal, or `GET visitor/` said so). */
export function closeGuestChat(reason: string | null = null): void {
  put({ closed: true, reason });
}

/** Open it again (the reader signed in, or a new day). */
export function reopenGuestChat(): void {
  put(OPEN);
}

export function readGuestAccess(): GuestAccess {
  return slot.value;
}

const subscribe = (listener: () => void) => {
  slot.listeners.add(listener);
  return () => void slot.listeners.delete(listener);
};

/** The current guest access, re-rendering on change. */
export function useGuestAccess(): GuestAccess {
  return useSyncExternalStore(subscribe, readGuestAccess, readGuestAccess);
}

/**
 * Ask the server whether this visitor may chat now (`GET <mount>/visitor/`, django-cfg 2.4.203+). Read-only on the server. Advisory: a failure, a 404 (an older
 * server) or an odd body reads as open, because the send-time `401 sign_in_required` stays the authority.
 */
export async function fetchGuestAccess(config: GuestAccessConfig): Promise<GuestAccess> {
  const { baseUrl, mount, store, trailingSlash = true } = config;
  const token = store.token();
  try {
    const response = await (config.fetch ?? fetch)(`${baseUrl}${mount}/visitor${trailingSlash ? '/' : ''}`, {
      method: 'GET',
      credentials: 'include',
      headers: { ...(config.contextHeaders?.() ?? {}), ...(token ? { 'X-Visitor-Token': token } : {}) },
    });
    if (!response.ok) return OPEN;
    const body = (await response.json().catch(() => null)) as { open?: unknown; reason?: unknown } | null;
    if (body?.open !== false) return OPEN;
    return { closed: true, reason: typeof body.reason === 'string' ? body.reason : null };
  } catch {
    return OPEN;
  }
}

/**
 * For a public chat's frame: while `enabled` (a guest is looking), ask the server once when it mounts and close guest chat if it says so; once `enabled` turns
 * false (the reader signed in) guest chat reads as open again. Returns the current access.
 */
export function useGuestAccessCheck(config: GuestAccessConfig & { enabled: boolean }): GuestAccess {
  const latest = useRef(config);
  latest.current = config;
  const { enabled, baseUrl, mount } = config;
  useEffect(() => {
    if (!enabled) {
      reopenGuestChat();
      return undefined;
    }
    let live = true;
    void fetchGuestAccess(latest.current).then((access) => {
      if (live && access.closed) closeGuestChat(access.reason);
    });
    return () => {
      live = false;
    };
  }, [enabled, baseUrl, mount]);
  return useGuestAccess();
}
