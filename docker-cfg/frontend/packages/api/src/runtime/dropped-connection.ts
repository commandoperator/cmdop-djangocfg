/**
 * A read whose connection the server closed is asked once more.
 *
 * A site's server keeps connections to Django open between requests. When a Django is replaced, a request on one of them ends with ECONNRESET
 * although the next Django serves already, and the page answers 500. Only on the server and only for reads: a write may have been done.
 */
const DROPPED = new Set(['ECONNRESET', 'ECONNREFUSED', 'EPIPE', 'UND_ERR_SOCKET']);
const PAUSE_MS = 100;
const DEPTH = 5;

/** The code of a closed connection stands somewhere down the causes: `TypeError: fetch failed` holds it. */
export function connectionDropped(error: unknown): boolean {
  let at: unknown = error;
  for (let depth = 0; depth < DEPTH && at !== null && typeof at === 'object'; depth += 1) {
    if ('code' in at && typeof at.code === 'string' && DROPPED.has(at.code)) return true;
    at = 'cause' in at ? at.cause : undefined;
  }
  return false;
}

export function mayAskAgain(method: string, error: unknown): boolean {
  return typeof window === 'undefined' && (method === 'GET' || method === 'HEAD') && connectionDropped(error);
}

export const shortPause = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, PAUSE_MS); });

/**
 * The signal of the second attempt, never without one: React answers a repeated fetch of one render from memory, the failure included, unless it
 * carries a signal. The caller's abort still counts.
 */
export function ownSignal(callers: AbortSignal | null | undefined): AbortSignal {
  const own = new AbortController().signal;
  return callers ? AbortSignal.any([callers, own]) : own;
}
