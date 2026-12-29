'use client';

import { useEffect, useState } from 'react';

import type { McpConnection, McpConnectionsState } from '../connections/useMcpConnections';
import { useOver } from '../setup/useOver';

interface Line {
  at: number;
  /** The programs at the time of the press; `null` when the list was not known. */
  known: ReadonlySet<string> | null;
  used: boolean;
}

const isNew = (one: McpConnection, { known, at }: Line) => (known ? !known.has(one.id) : Date.parse(one.createdAt) >= at);

/**
 * The last line made in the block. `waiting`: it is in the clipboard and still works, so nothing here may offer to copy
 * something else. `used`: a new program has connected since.
 */
export function useLine(state: McpConnectionsState) {
  const [line, setLine] = useState<Line | null>(null);
  const over = useOver(line?.at ?? null);
  const used = line !== null && (line.used || (state.kind === 'ready' && state.connections.some((one) => isNew(one, line))));

  // Kept: the new program may be ended again, and the line is no better for it.
  useEffect(() => {
    if (used) setLine((now) => (now && !now.used ? { ...now, used: true } : now));
  }, [used]);

  return {
    at: line?.at ?? null,
    used,
    waiting: line !== null && !used && !over,
    made: () => setLine({ at: Date.now(), known: state.kind === 'ready' ? new Set(state.connections.map((one) => one.id)) : null, used: false }),
  };
}
