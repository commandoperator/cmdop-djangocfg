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

/** Relative when the API's origin is not known, as while a page is drawn on the server: a bad address must not throw there. */
function connectionsUrl(server?: Partial<McpServer>): string {
  try {
    return `${new URL(resolveMcpServer(server).url).origin}${CONNECTIONS_PATH}`;
  } catch {
    return CONNECTIONS_PATH;
  }
}

/** The signed-in person's connected programs, and the end of one. A guest has none, and nothing is asked for. */
export function useMcpConnections(server?: Partial<McpServer>) {
  const { isAuthenticated, isLoading, freshToken } = useAuth();
  const [state, setState] = useState<McpConnectionsState>({ kind: 'loading' });
  const url = connectionsUrl(server);
  const token = useRef(freshToken);
  token.current = freshToken;
  /* Only the newest reading counts: an older answer must not bring an ended program back. */
  const reading = useRef(0);
  /* An answer that was under way during a disconnect still names the program. */
  const ended = useRef(new Set<string>());
  const kind = useRef(state.kind);
  kind.current = state.kind;
  const refreshing = useRef(false);

  const call = useCallback(async (address: string, method: string) => {
    const bearer = await token.current();
    return fetch(address, { method, credentials: 'omit', headers: { Authorization: `Bearer ${bearer ?? ''}` } });
  }, []);

  const read = useCallback(async (): Promise<McpConnectionsState> => {
    try {
      const response = await call(url, 'GET');
      const connections = response.ok ? readConnections(await response.json()) : null;
      if (connections) return { kind: 'ready', connections: connections.filter((one) => !ended.current.has(one.id)) };
    } catch {
      /* said by `failed` */
    }
    return { kind: 'failed' };
  }, [call, url]);

  const reload = useCallback(async () => {
    const mine = ++reading.current;
    setState({ kind: 'loading' });
    const next = await read();
    if (mine === reading.current) setState(next);
  }, [read]);

  /** Ask again without a word: what is shown stays until there is an answer, and stays when there is none. */
  const refresh = useCallback(async () => {
    if (refreshing.current || kind.current === 'loading') return;
    refreshing.current = true;
    const mine = ++reading.current;
    const next = await read();
    refreshing.current = false;
    if (mine === reading.current && next.kind === 'ready') setState(next);
  }, [read]);

  useEffect(() => {
    if (!isLoading && isAuthenticated) void reload();
    // Nobody is signed in: one person's programs must not wait here for the next.
    else setState((now) => (now.kind === 'loading' ? now : { kind: 'loading' }));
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
      ended.current.add(id);
      setState((now) => (now.kind === 'ready' ? { kind: 'ready', connections: now.connections.filter((one) => one.id !== id) } : now));
      return true;
    },
    [call, url],
  );

  return { state, reload, refresh, disconnect };
}
