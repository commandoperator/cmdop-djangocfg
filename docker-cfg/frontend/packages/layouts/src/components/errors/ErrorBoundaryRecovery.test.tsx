// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ErrorBoundary } from './ErrorBoundary';

vi.mock('@djangocfg/i18n', () => ({ getT: (key: string) => key }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => vi.restoreAllMocks());

function BrokenChild(): never {
  throw new Error('synthetic render failure');
}

describe('ErrorBoundary optional native recovery', () => {
  it('renders the reviewed link and reports the original crash', () => {
    const previous = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const onError = vi.fn();
    const host = document.createElement('div');
    act(() => {
      createRoot(host).render(
        <ErrorBoundary
          recoveryHref="/en/catalog/"
          recoveryLabel="Browse catalog"
          onError={onError}
        >
          <BrokenChild />
        </ErrorBoundary>,
      );
    });
    expect(host.querySelectorAll('button')).toHaveLength(1);
    expect(host.querySelector('a[href="/en/catalog/"]')?.textContent).toBe('Browse catalog');
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0]?.[0]).toBeInstanceOf(Error);
    expect((onError.mock.calls[0]?.[0] as Error).message).toBe('synthetic render failure');
    previous.mockRestore();
  });

  it('keeps the one-button fallback for an existing consumer', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const host = document.createElement('div');
    act(() => createRoot(host).render(
      <ErrorBoundary><BrokenChild /></ErrorBoundary>,
    ));
    expect(host.querySelectorAll('button')).toHaveLength(1);
    expect(host.querySelector('a')).toBeNull();
  });
});
