/**
 * @vitest-environment jsdom
 */
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

const setSounds = vi.fn();

vi.mock('./createSoundBus', () => ({
  createSoundBus: () => ({
    play: vi.fn(),
    preload: vi.fn(),
    setSounds,
    unlock: vi.fn(),
    subscribeUnlock: () => () => undefined,
    isUnlocked: () => false,
    dispose: vi.fn(),
  }),
}));

import { useNotificationSounds } from './useNotificationSounds';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Probe({ tick }: { tick: number }) {
  useNotificationSounds<'ping'>({ storageKey: 'test-sounds' });
  return <span>{tick}</span>;
}

describe('useNotificationSounds without sounds', () => {
  it('does not re-run the sound effects on every render', () => {
    const root = createRoot(document.createElement('div'));
    act(() => root.render(<Probe tick={0} />));
    const afterMount = setSounds.mock.calls.length;
    for (const tick of [1, 2, 3]) act(() => root.render(<Probe tick={tick} />));
    expect(setSounds.mock.calls.length).toBe(afterMount);
    act(() => root.unmount());
  });
});
