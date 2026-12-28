'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '@djangocfg/api/auth';

import type { McpServer } from '../install';
import { resolveMcpServer } from '../server';

/** Where django-cfg lists a person's connected programs (2.4.282), on the API's own origin. */
export const CONNECTIONS_PATH = '/cfg/mcp/connections/';

export interface McpConnection {
  id: string;
  /** What the program calls itself; empty when it said nothing. */
  client: string;
  /** Where its sign-in returned to; empty after a setup code. */
  host: string;
  /** The project's own word on it (`oauth_grant_terms`), never interpreted here. */
  value: string;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
}

export type McpConnectionsState = { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; connections: readonly McpConnection[] };

const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const time = (value: unknown): string | null => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null);

/** The server's rows, or `null` for an answer of another shape. */
export function readConnections(body: unknown): McpConnection[] | null {
  const rows = (body as { connections?: unknown } | null)?.connections;
  if (!Array.isArray(rows)) return null;
  return rows.flatMap((row: Record<string, unknown>) => {
    const createdAt = time(row?.created_at);
    if (!text(row?.id) || !createdAt) return [];
    return [{ id: text(row.id), client: text(row.client), host: text(row.client_host), value: text(row.value), createdAt, lastUsedAt: time(row.last_used_at), expiresAt: time(row.expires_at) }];
  });
}

/** The signed-in person's connected programs, and the end of one. A guest has none, and nothing is asked for. */
export function useMcpConnections(server?: Partial<McpServer>) {
  const { isAuthenticated, isLoading, freshToken } = useAuth();
  const [state, setState] = useState<McpConnectionsState>({ kind: 'loading' });
  const url = `${new URL(resolveMcpServer(server).url).origin}${CONNECTIONS_PATH}`;
  const token = useRef(freshToken);
  token.current = freshToken;
  /* Only the newest reading counts: an older answer must not bring an ended program back. */
  const reading = useRef(0);

  const call = useCallback(async (address: string, method: string) => {
    const bearer = await token.current();
    return fetch(address, { method, credentials: 'omit', headers: { Authorization: `Bearer ${bearer ?? ''}` } });
  }, []);

  const reload = useCallback(async () => {
    const mine = ++reading.current;
    setState({ kind: 'loading' });
    let next: McpConnectionsState = { kind: 'failed' };
    try {
      const response = await call(url, 'GET');
      const connections = response.ok ? readConnections(await response.json()) : null;
      if (connections) next = { kind: 'ready', connections };
    } catch {
      /* said by `failed` */
    }
    if (mine === reading.current) setState(next);
  }, [call, url]);

  useEffect(() => {
    if (!isLoading && isAuthenticated) void reload();
    return () => {
      reading.current += 1;
    };
  }, [isLoading, isAuthenticated, reload]);

  /** `true` once the server has ended it; only then does it leave the list. A 404 means that it was gone already. */
  const disconnect = useCallback(
    async (id: string): Promise<boolean> => {
      try {
        const response = await call(`${url}${encodeURIComponent(id)}/`, 'DELETE');
        if (!response.ok && response.status !== 404) return false;
      } catch {
        return false;
      }
      setState((now) => (now.kind === 'ready' ? { kind: 'ready', connections: now.connections.filter((one) => one.id !== id) } : now));
      return true;
    },
    [call, url],
  );

  return { state, reload, disconnect };
}
