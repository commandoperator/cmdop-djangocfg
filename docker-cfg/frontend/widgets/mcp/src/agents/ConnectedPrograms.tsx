'use client';

import { useId, type ReactNode, type RefObject } from 'react';

import type { Locale } from '@djangocfg/i18n/copy';

import { McpConnectionsList, type McpConnectionsListProps } from '../connections/McpConnectionsList';
import type { McpConnection } from '../connections/useMcpConnections';
import { useMcpCopy } from '../i18n';

export interface ConnectedProgramsProps {
  list: McpConnectionsListProps['list'];
  describe?: (connection: McpConnection) => ReactNode;
  /** Takes focus when the program that had it is gone. */
  boxRef: RefObject<HTMLDivElement | null>;
  locale?: Locale;
}

/** The list in `McpAgents`, under a name of its own. */
export function ConnectedPrograms({ list, describe, boxRef, locale }: ConnectedProgramsProps) {
  const copy = useMcpCopy(locale).agents;
  const id = useId();
  return (
    <div ref={boxRef} tabIndex={-1} role="group" aria-labelledby={id} className="flex flex-col gap-1">
      <span id={id} className="text-muted-foreground">
        {copy.connections}
      </span>
      <McpConnectionsList list={list} describe={describe} empty={copy.empty} locale={locale} />
    </div>
  );
}
