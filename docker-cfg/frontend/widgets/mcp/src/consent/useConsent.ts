'use client';

import { useMemo, useRef, useState } from 'react';

import { useAuth } from '@djangocfg/api/auth';

import { useMcpCopy } from '../i18n';
import { settleDecision, UNREACHABLE, type ConsentOutcome } from './outcome';
import { isLoopbackHost, readSignedRequest } from './signedRequest';

export interface UseConsentArgs {
  /** Django's origin, where `<mcpPath>oauth/approve/` lives. */
  apiUrl: string;
  mcpPath?: string;
  /** The signed request from the authorize redirect; empty when the link carried none. */
  request: string;
  /** The client's name from the query, used when the signed request has none. */
  clientHint?: string | null;
  /** What the person chose in the host's own words above the buttons; the project's `oauth_grant_terms` judges it. */
  choice?: unknown;
}

/** One view at a time: the card renders exactly this, never a mix. */
export type ConsentView =
  | { kind: 'invalid' }
  | { kind: 'checking' }
  /** Waiting for the person: Allow or Cancel. Nothing is sent before a press. */
  | { kind: 'ready' }
  | { kind: 'sending' }
  /** The server said yes; the browser is on its way back to the assistant. */
  | { kind: 'approved' }
  /** The person cancelled; the browser returns to the assistant with `access_denied`. */
  | { kind: 'denied' }
  /** A decision did not go through. `retry`: the buttons stay and the same request can be answered again. */
  | { kind: 'rejected'; message: string; retry: boolean };

/**
 * The consent flow as a state machine. It reads nothing from the address: the surface passes the `request` in.
 * It never decides on its own: `decide` runs only from the person's press, and a second press while one is in
 * flight is ignored.
 */
export function useConsent({ apiUrl, mcpPath = '/mcp/', request, clientHint, choice }: UseConsentArgs) {
  const copy = useMcpCopy().consent;
  const { isAuthenticated, isLoading, user, freshToken } = useAuth();
  const [outcome, setOutcome] = useState<ConsentOutcome | { kind: 'idle' } | { kind: 'sending' }>({ kind: 'idle' });
  const inFlight = useRef(false);

  const approveUrl = `${apiUrl.replace(/\/$/, '')}/${mcpPath.replace(/^\/|\/$/g, '')}/oauth/approve/`;
  /* Name and destination from the signed request (display only); the query's `client` is the fallback. */
  const signed = useMemo(() => readSignedRequest(request), [request]);
  const client = (signed?.client ?? clientHint ?? copy.unknownClient).slice(0, 80);
  const host = signed?.host;

  const decide = async (allow: boolean) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setOutcome({ kind: 'sending' });
    let next: ConsentOutcome;
    try {
      const token = await freshToken();
      const response = await fetch(approveUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? ''}` },
        body: JSON.stringify({ request, allow, ...(allow && choice !== undefined ? { choice } : {}) }),
      });
      next = settleDecision(allow, response.status, await response.json().catch(() => null));
    } catch {
      next = UNREACHABLE;
    }
    setOutcome(next);
    if (next.kind === 'rejected') {
      inFlight.current = !next.retry;
      return;
    }
    window.location.assign(next.to);
  };

  let view: ConsentView;
  if (!request) view = { kind: 'invalid' };
  else if (isLoading || !isAuthenticated) view = { kind: 'checking' };
  else if (outcome.kind === 'sending') view = { kind: 'sending' };
  else if (outcome.kind === 'approved') view = { kind: 'approved' };
  else if (outcome.kind === 'denied') view = { kind: 'denied' };
  else if (outcome.kind === 'rejected') view = { kind: 'rejected', message: outcome.reason === 'refused' ? outcome.message : copy[outcome.reason], retry: outcome.retry };
  else view = { kind: 'ready' };

  return { view, client, host, loopback: isLoopbackHost(host), email: user?.email, decide };
}
