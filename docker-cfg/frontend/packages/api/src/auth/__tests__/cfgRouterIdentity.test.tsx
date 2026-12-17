/**
 * `useCfgRouter` returns one object across re-renders (complex-components safety plan, step 5). Callers put the
 * router in effect dependencies: the sign-in success screen's redirect timer restarted on every re-render while
 * this was a new object each time, so a screen that kept re-rendering never left.
 */

// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const nextRouter = { push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => nextRouter }));

import { useCfgRouter } from '../hooks/useCfgRouter';

describe('useCfgRouter', () => {
  it('is the same object after a re-render', () => {
    const { result, rerender } = renderHook(() => useCfgRouter());
    const first = result.current;
    rerender();
    rerender();
    expect(result.current).toBe(first);
  });
});
