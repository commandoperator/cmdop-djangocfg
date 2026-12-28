'use client';

import { Check, Loader2, TriangleAlert } from 'lucide-react';

import type { ReactNode } from 'react';

import { Button } from '@djangocfg/ui-core';
import type { Locale } from '@djangocfg/i18n/copy';

import { fill, useMcpCopy } from '../i18n';
import { resolveMcpServer } from '../server';
import type { McpServer } from '../install';
import { useConsent, type ConsentView } from './useConsent';

/** Touch-friendly height for the two decisions. */
const TOUCH = 'min-h-10 [@media(pointer:coarse)]:min-h-11';
const BAR = 'flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm';

export interface McpApprovalProps {
  request: string;
  server?: Partial<McpServer>;
  /** Sent with Allow, for the project's `oauth_grant_terms`. Plain JSON, up to 2 KB. */
  choice?: unknown;
  /** `false` keeps Allow shut until the person has chosen. Cancel always works. */
  canAllow?: boolean;
  /** The host's own words and fields, between who asks and the two buttons. */
  children?: ReactNode;
}

/**
 * An assistant's request (on `McpConsentPage`, `/connect/mcp/authorize#request=…`): where access would go, who asks, and
 * Allow / Cancel. Nothing is sent until the person presses one; a link opened by someone else's page cannot grant.
 */
export function McpApproval({ request, server, choice, canAllow, children }: McpApprovalProps) {
  const { url } = resolveMcpServer(server);
  const { origin, pathname } = new URL(url);
  const { view, client, host, loopback, decide } = useConsent({ apiUrl: origin, mcpPath: pathname, request, choice });
  return (
    <McpApprovalView view={view} client={client} host={host} loopback={loopback} canAllow={canAllow} onDecide={(allow) => void decide(allow)}>
      {children}
    </McpApprovalView>
  );
}

export interface McpApprovalViewProps {
  view: ConsentView;
  /** The name the client registered: a claim, shown as one. */
  client: string;
  /** Where the code goes (`host[:port]` of the redirect): the fact the person decides on. */
  host?: string;
  /** `host` is localhost / 127.0.0.1 / [::1]. */
  loopback: boolean;
  /** Called only from a press of Allow (`true`) or Cancel (`false`). */
  onDecide: (allow: boolean) => void;
  locale?: Locale;
  canAllow?: boolean;
  children?: ReactNode;
}

/**
 * The consent card without the network: one `view` at a time. The destination host comes first because the
 * client's name is whatever the client registered.
 */
export function McpApprovalView({ view, client, host, loopback, onDecide, locale, canAllow = true, children }: McpApprovalViewProps) {
  const copy = useMcpCopy(locale).consent;

  if (view.kind === 'invalid') return null;
  if (view.kind === 'rejected' && !view.retry) {
    return (
      <span role="alert" className={`${BAR} text-destructive`}>
        {view.message}
      </span>
    );
  }
  if (view.kind === 'approved' || view.kind === 'denied') {
    return (
      <span role="status" className={BAR}>
        <Check className="size-4 text-foreground" aria-hidden />
        {view.kind === 'approved' ? copy.connected.replace('{client}', client) : copy.denied}
      </span>
    );
  }

  const busy = view.kind !== 'ready' && view.kind !== 'rejected';
  return (
    <section aria-labelledby="mcp-consent-title" className="flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-4 text-sm">
      <h3 id="mcp-consent-title" className="text-base font-medium text-foreground">
        {copy.title}
      </h3>
      <p className="text-foreground">
        {host
          ? fill(copy.destination, {
              host: (
                <strong className="break-all font-semibold">
                  <bdi dir="ltr">{host}</bdi>
                </strong>
              ),
            })
          : copy.unknownDestination}
      </p>
      <p className="text-muted-foreground">{copy.client.replace('{client}', client)}</p>
      {loopback ? (
        <p className="flex items-start gap-2 text-foreground">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {copy.loopback}
        </p>
      ) : null}
      {children}
      {view.kind === 'rejected' ? (
        <p role="alert" className="text-destructive">
          {view.message}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" className={TOUCH} disabled={busy || !canAllow} onClick={() => onDecide(true)}>
          {view.kind === 'sending' ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          {copy.allow}
        </Button>
        <Button type="button" size="sm" variant="ghost" className={TOUCH} disabled={busy} onClick={() => onDecide(false)}>
          {copy.cancel}
        </Button>
      </div>
    </section>
  );
}
