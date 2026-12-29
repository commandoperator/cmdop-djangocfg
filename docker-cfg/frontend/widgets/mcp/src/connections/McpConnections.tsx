'use client';

import type { ReactNode } from 'react';

import type { Locale } from '@djangocfg/i18n/copy';

import type { McpServer } from '../install';
import { McpConnectionsList } from './McpConnectionsList';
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
export function McpConnections({ server, ...shown }: McpConnectionsProps) {
  return <McpConnectionsList list={useMcpConnections(server)} {...shown} />;
}
