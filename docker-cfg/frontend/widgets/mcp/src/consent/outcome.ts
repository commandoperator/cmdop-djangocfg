// What one answer from `oauth/approve/` means, without React: testable headless.

import { safeRedirect } from './signedRequest';

export type ConsentOutcome =
  /** The browser goes back to the assistant: with a code after Allow, with `access_denied` after Cancel. */
  | { kind: 'approved' | 'denied'; to: string }
  /** No redirect. `retry`: the same request can be answered again (it is still valid). */
  | { kind: 'rejected'; reason: 'expired' | 'failed' | 'unreachable'; retry: boolean };

/** Only a 2xx with a safe `redirect_to` moves the browser; a 400 is a dead request, anything else may be tried again. */
export function settleDecision(allow: boolean, status: number, body: unknown): ConsentOutcome {
  const target = status >= 200 && status < 300 ? safeRedirect((body as { redirect_to?: unknown } | null)?.redirect_to) : undefined;
  if (target) return { kind: allow ? 'approved' : 'denied', to: target };
  if (status === 400) return { kind: 'rejected', reason: 'expired', retry: false };
  return { kind: 'rejected', reason: 'failed', retry: true };
}

/** A thrown fetch: the server was not reached, so nothing was decided and the person can press again. */
export const UNREACHABLE: ConsentOutcome = { kind: 'rejected', reason: 'unreachable', retry: true };
