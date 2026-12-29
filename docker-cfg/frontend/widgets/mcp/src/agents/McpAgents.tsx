'use client';

import { useRef, type ReactNode } from 'react';

import { useAuth } from '@djangocfg/api/auth';
import type { Locale } from '@djangocfg/i18n/copy';
import { cn } from '@djangocfg/ui-core';

import { useMcpConnections, type McpConnection } from '../connections/useMcpConnections';
import { fill, useMcpCopy } from '../i18n';
import type { McpServer } from '../install';
import { resolveMcpServer } from '../server';
import { McpSetupButton, type McpSetupButtonProps } from '../setup/McpSetupButton';
import { useServerName } from '../setup/serverName';
import { ConnectedPrograms } from './ConnectedPrograms';
import { FirstQuestions } from './FirstQuestions';
import { useFreshList } from './useFreshList';
import { useKeptFocus } from './useKeptFocus';
import { useLine } from './useLine';

export interface McpAgentsProps extends Pick<McpSetupButtonProps, 'promptUrl' | 'choice' | 'onCopied'> {
  /** The MCP server; defaults like the rest of the widget, and so does the name in the words. */
  server?: Partial<McpServer>;
  /** The host's own sentence in place of ours: what this is and whose. */
  about?: ReactNode;
  /** What to ask the agent first, in the host's words and language. The first three are shown; copy buttons come once a program is connected. */
  questions?: readonly string[];
  /** The host's own part, between the button and the rest: what the connection is for, say (see `choice`). */
  children?: ReactNode;
  /** The project's words for a connection's `value` ("Reads the project Atlas"). */
  describe?: (connection: McpConnection) => ReactNode;
  locale?: Locale;
  className?: string;
}

/**
 * All that a settings page, or a page of its own, needs around "Connect your agent": what it is, the button, first
 * questions and the programs that are connected. The heading is the page's. A guest gets no list; the button works.
 *
 * The button and the host's part stand on top and never move. Below them the list comes first once a program is connected.
 * The questions can be copied only then, and not while a line made here waits to be pasted: it works once, and a copied
 * question would throw it out of the clipboard.
 */
export function McpAgents({ server, promptUrl, choice, onCopied, about, questions = [], children, describe, locale, className }: McpAgentsProps) {
  const copy = useMcpCopy(locale).agents;
  const { url, name: ownName } = resolveMcpServer(server);
  const name = useServerName(url, Boolean(server?.name)) ?? ownName;
  const { isAuthenticated, isLoading } = useAuth();
  const list = useMcpConnections(server);
  const line = useLine(list.state);
  useFreshList(list.refresh, isAuthenticated, line.at);
  const programs = useRef<HTMLDivElement>(null);
  const keptFocus = useKeptFocus(programs);
  const loading = isLoading || (isAuthenticated && list.state.kind === 'loading');
  const connected = isAuthenticated && list.state.kind === 'ready' && list.state.connections.length > 0;

  // Keyed, so that a change of order moves the same elements. While the list loads there are no questions: which comes first is not known yet.
  const asking = <FirstQuestions key="questions" title={copy.questions} questions={questions} copyable={connected && !line.waiting} />;
  const having = isLoading || isAuthenticated ? <ConnectedPrograms key="programs" list={list} describe={describe} boxRef={programs} locale={locale} /> : null;

  return (
    <div className={cn('flex w-full min-w-0 max-w-2xl flex-col gap-4 text-sm text-foreground', className)}>
      <div className="break-words">{about ?? fill(copy.about, { name: <bdi>{name}</bdi> })}</div>
      <McpSetupButton
        server={server}
        promptUrl={promptUrl}
        choice={choice}
        onCopied={onCopied}
        onLine={line.made}
        used={line.used}
        locale={locale}
        className="items-start text-start"
      />
      {children}
      <div className="flex flex-col gap-4 empty:hidden" {...keptFocus}>
        {loading ? having : connected ? [having, asking] : [asking, having]}
      </div>
    </div>
  );
}
