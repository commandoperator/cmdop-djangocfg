/**
 * Cookie-header parsing is server-safe. Session-cookie configuration belongs to one browser page;
 * server renders validate the option without retaining it across requests.
 */

/** The value of cookie `name` in a `Cookie` request header, or `null`. */
export function readCookie(cookieHeader: string | null | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const wanted = encodeURIComponent(name);
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() !== wanted) continue;
    try {
      return decodeURIComponent(part.slice(eq + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

export const AUTH_SLOT = Symbol.for('djangocfg.api.auth');
const COOKIE_SLOT = Symbol.for('djangocfg.api.auth.cookies');
type CookieSlots = { [AUTH_SLOT]?: unknown; [COOKIE_SLOT]?: AuthCookiesConfig };

/** Browser-page policy. Isolation always uses a distinct namespace and host-only cookies. */
export type AuthCookiesConfig =
  | { readonly mode: 'legacy' }
  | { readonly mode: 'isolated'; readonly namespace: string };

const LEGACY_COOKIES: AuthCookiesConfig = Object.freeze({ mode: 'legacy' });

export function getAuthCookiesConfig(): AuthCookiesConfig {
  if (typeof window === 'undefined') return LEGACY_COOKIES;
  return (globalThis as CookieSlots)[COOKIE_SLOT] ?? LEGACY_COOKIES;
}

/**
 * Select before the first auth-store access. Repeating the same policy is harmless;
 * replacing a configured policy or a live page's implicit legacy policy requires a reload.
 * SSR validates only: it must never keep one request's selection for another request.
 */
export function configureAuthCookies(config: AuthCookiesConfig): void {
  let next: AuthCookiesConfig;
  if (config?.mode === 'legacy') next = LEGACY_COOKIES;
  else if (config?.mode === 'isolated' && typeof config.namespace === 'string'
    && /^[a-z][a-z0-9_]{0,47}$/.test(config.namespace)) {
    next = Object.freeze({ mode: 'isolated', namespace: config.namespace });
  } else {
    throw new TypeError('Invalid auth cookie policy: use legacy or isolated with a lowercase namespace of 1–48 letters, digits or underscores.');
  }
  if (typeof window === 'undefined') return;
  if (next.mode === 'isolated' && window.location.protocol !== 'https:') {
    throw new Error('Isolated auth cookies require HTTPS and browser-enforced __Host- cookie names.');
  }
  const holder = globalThis as CookieSlots;
  const current = getAuthCookiesConfig();
  const same = current.mode === next.mode && (current.mode === 'legacy'
    || (next.mode === 'isolated' && current.namespace === next.namespace));
  if (!same && (holder[COOKIE_SLOT] !== undefined || holder[AUTH_SLOT] !== undefined)) {
    throw new Error('Auth cookie policy is already fixed for this page. Configure it before any auth-store access; reload to change it.');
  }
  if (holder[COOKIE_SLOT] === undefined) holder[COOKIE_SLOT] = next;
}
