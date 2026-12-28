import { describe, expect, it } from 'vitest';

import { readConnections } from './useMcpConnections';

const row = { id: 'a', client: 'Claude', client_host: 'claude.ai', value: 'project:7', created_at: '2026-12-28T10:00:00Z', last_used_at: null, expires_at: '2027-03-28T10:00:00Z', began_by: 'consent' };

describe('the connected programs of the server', () => {
  it('are read with their times', () => {
    expect(readConnections({ connections: [row] })).toEqual([
      { id: 'a', client: 'Claude', host: 'claude.ai', value: 'project:7', createdAt: row.created_at, lastUsedAt: null, expiresAt: row.expires_at },
    ]);
  });

  it('leave out what cannot be ended or dated, and an answer of another shape is a failure and no empty list', () => {
    expect(readConnections({ connections: [{ ...row, id: null }, { ...row, created_at: 'soon' }, null] })).toEqual([]);
    for (const odd of [null, {}, [], { connections: 'none' }, { detail: 'Not found.' }]) expect(readConnections(odd)).toBeNull();
  });
});
