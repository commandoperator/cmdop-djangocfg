'use client';

import { Loader2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { Button } from '@djangocfg/ui-core';
import type { Locale } from '@djangocfg/i18n/copy';

import { useMcpCopy, useMcpLocale } from '../i18n';
import type { McpServer } from '../install';
import { useMcpConnections, type McpConnection } from './useMcpConnections';

export interface McpConnectionsProps {
  /** Only its origin counts: the list lives at `/cfg/mcp/connections/` there. Defaults like the rest of the widget. */
  server?: Partial<McpServer>;
  /** The project's words for a connection's `value` ("Reads the project Atlas"). Without it the value is not shown. */
  describe?: (connection: McpConnection) => ReactNode;
  locale?: Locale;
  className?: string;
}

/**
 * The programs that a person connected, with Disconnect for each. For a settings or security page; the heading is the
 * page's. Needs django-cfg 2.4.282.
 */
export function McpConnections({ server, describe, locale, className }: McpConnectionsProps) {
  const copy = useMcpCopy(locale).connections;
  const { state, reload, disconnect } = useMcpConnections(server);
  const wrap = ['flex flex-col gap-2 text-sm', className].filter(Boolean).join(' ');

  if (state.kind === 'loading') return <div className={`${wrap} min-h-16 animate-pulse rounded-lg bg-muted/40`} aria-busy="true" />;
  if (state.kind === 'failed') {
    return (
      <div role="alert" className={wrap}>
        <span className="text-foreground">{copy.loadFailed}</span>
        <Button type="button" size="sm" variant="outline" className="self-start" onClick={() => void reload()}>
          {copy.retry}
        </Button>
      </div>
    );
  }
  if (!state.connections.length) return <p className={`${wrap} text-muted-foreground`}>{copy.empty}</p>;
  return (
    <ul className={wrap}>
      {state.connections.map((one) => (
        <Row key={one.id} connection={one} about={describe?.(one)} onDisconnect={() => disconnect(one.id)} locale={locale} />
      ))}
    </ul>
  );
}

function Row({ connection, about, onDisconnect, locale }: { connection: McpConnection; about?: ReactNode; onDisconnect: () => Promise<boolean>; locale?: Locale }) {
  const all = useMcpCopy(locale);
  const copy = all.connections;
  const language = useMcpLocale(locale);
  const [step, setStep] = useState<'idle' | 'asking' | 'sending' | 'failed'>('idle');
  const client = (connection.client || all.consent.unknownClient).slice(0, 80);
  const day = (value: string) => new Intl.DateTimeFormat(language, { dateStyle: 'medium' }).format(new Date(value));

  const press = async () => {
    setStep('sending');
    if (!(await onDisconnect())) setStep('failed');
  };

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-border px-3 py-2">
      <div className="flex min-w-0 flex-1 basis-56 flex-col">
        {/* A gap and no margin: the host has a direction of its own, and its "start" is the other side in a right-to-left one. */}
        <span className="flex min-w-0 flex-wrap gap-x-2 text-foreground">
          <bdi className="min-w-0 truncate font-medium">{client}</bdi>
          {connection.host ? (
            <bdi dir="ltr" className="min-w-0 truncate text-muted-foreground">
              {connection.host}
            </bdi>
          ) : null}
        </span>
        {about ? <span className="text-foreground">{about}</span> : null}
        <span className="text-xs text-muted-foreground">
          {[
            copy.connected.replace('{date}', day(connection.createdAt)),
            connection.lastUsedAt ? copy.lastUsed.replace('{date}', day(connection.lastUsedAt)) : copy.notUsed,
            ...(connection.expiresAt ? [copy.ends.replace('{date}', day(connection.expiresAt))] : []),
          ].join(' · ')}
        </span>
      </div>
      {step === 'idle' ? (
        <Button type="button" size="sm" variant="outline" aria-label={`${copy.disconnect}: ${client}`} onClick={() => setStep('asking')}>
          {copy.disconnect}
        </Button>
      ) : (
        <div className="flex basis-full flex-wrap items-center gap-2">
          <span role={step === 'failed' ? 'alert' : 'status'} className={step === 'failed' ? 'text-destructive' : 'text-foreground'}>
            {(step === 'failed' ? copy.endFailed : copy.confirm).replace('{client}', client)}
          </span>
          <Button type="button" size="sm" variant="destructive" disabled={step === 'sending'} onClick={() => void press()}>
            {step === 'sending' ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {copy.disconnect}
          </Button>
          <Button type="button" size="sm" variant="ghost" autoFocus disabled={step === 'sending'} onClick={() => setStep('idle')}>
            {copy.keep}
          </Button>
        </div>
      )}
    </li>
  );
}
