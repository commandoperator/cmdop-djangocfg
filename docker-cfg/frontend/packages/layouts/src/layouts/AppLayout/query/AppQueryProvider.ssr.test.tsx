import React from 'react';
import { renderToString } from 'react-dom/server';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';

import { AppQueryProvider } from './AppQueryProvider';

describe('request-scoped query clients on the server', () => {
  it.each(['app', 'session'] as const)('never shares a %s scope across independent SSR renders', scope => {
    expect(typeof window).toBe('undefined');
    const clients: QueryClient[] = [];
    const key = ['synthetic', 'account'] as const;
    const seen: unknown[] = [];
    function Probe({ request }: { request: string }) {
      const client = useQueryClient();
      clients.push(client);
      seen.push(client.getQueryData(key));
      // Seed the first request only to detect accidental module-level reuse.
      if (request === 'first') client.setQueryData(key, 'first-fixture');
      return <span>{request}</span>;
    }
    try {
      renderToString(<AppQueryProvider queryScope={scope}><Probe request="first" /></AppQueryProvider>);
      renderToString(<AppQueryProvider queryScope={scope}><Probe request="second" /></AppQueryProvider>);
      expect(clients).toHaveLength(2);
      expect(clients[0]).not.toBe(clients[1]);
      expect(seen).toEqual([undefined, undefined]);
    } finally {
      for (const client of clients) client.clear();
    }
  });
});
