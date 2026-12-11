// @vitest-environment jsdom
import { act, render } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';

import { createMockServer } from '../testing';
import { RealtimeProvider } from './RealtimeProvider';
import { useTopic } from './use-topic';

const auth = vi.hoisted(() => ({ token: 'A', version: 1 }));
vi.mock('@djangocfg/api/auth', () => ({
  useAuth: () => ({ getToken: () => auth.token }),
  useSession: () => ({ status: 'authenticated', sessionVersion: auth.version, accessToken: auth.token }),
}));

function Feed() {
  useTopic('demo.pings', () => {});
  return null;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('reconnects on account replacement and a new login but keeps a refreshed session connected', async () => {
  vi.useFakeTimers();
  const server = createMockServer({ ping: 0 });
  vi.stubGlobal('WebSocket', server.WebSocket);
  const tree = () => (
    <StrictMode>
      <RealtimeProvider url={server.url}><Feed /></RealtimeProvider>
    </StrictMode>
  );
  const view = render(tree());
  const settle = () => act(() => vi.advanceTimersByTimeAsync(6_000));
  const tokens = () => server.received.filter(({ frame }) => frame.op === 'auth').map(({ frame }) => frame.token);
  try {
    await settle();
    expect(tokens()).toEqual(['A']);
    auth.token = 'A-refreshed';
    view.rerender(tree());
    await settle();
    expect(tokens()).toEqual(['A']);
    auth.token = 'B';
    auth.version++;
    view.rerender(tree());
    await settle();
    expect(tokens()).toEqual(['A', 'B']);
    auth.token = 'B-again';
    auth.version++;
    view.rerender(tree());
    await settle();
    expect(tokens()).toEqual(['A', 'B', 'B-again']);
    expect(server.subscribers('demo.pings')).toBe(1);
  } finally {
    view.unmount();
    await act(() => vi.advanceTimersByTimeAsync(35_000));
  }
  expect(server.connections).toBe(0);
});
