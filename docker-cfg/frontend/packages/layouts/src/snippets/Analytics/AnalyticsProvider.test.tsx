// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

import { AnalyticsProvider } from './AnalyticsProvider';

const f = vi.hoisted(() => ({
  visit: vi.fn((_options: unknown) => ({ name: 'visit' })),
  google: vi.fn((_options: unknown) => ({ name: 'ga4' })),
  create: vi.fn((_options: unknown) => ({ name: 'djangocfg' })),
  token: vi.fn(() => 'synthetic-token'),
  needsRefresh: vi.fn(() => false),
  fresh: vi.fn(async () => 'renewed'),
  credentials: vi.fn((_default: string) => 'same-origin'),
}));
vi.mock('@djangocfg/analytics', () => ({
  djangocfg: f.create,
  ga4: f.google,
  AnalyticsProvider: ({ children }: { children: React.ReactNode }) => children,
  PageviewTracker: () => null,
  useAnalyticsClient: () => null,
  visitMemory: f.visit,
}));
vi.mock('@djangocfg/api', () => ({
  auth: { getToken: f.token, needsRefresh: f.needsRefresh, freshToken: f.fresh, getRequestCredentials: f.credentials },
}));
vi.mock('@djangocfg/api/auth', () => ({ useAuth: () => ({ user: null }), setAnalyticsSink: vi.fn() }));
vi.mock('@djangocfg/i18n', () => ({ useLocaleOptional: () => undefined }));
vi.mock('../../hooks/usePathnameWithoutLocale', () => ({ usePathnameWithoutLocale: () => '/' }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('layouts first-party analytics transport selection', () => {
  it('retains direct mode by default and updates the mounted ingest path without changing credentials', () => {
    const root = createRoot(document.createElement('div'));
    try {
      act(() => root.render(<AnalyticsProvider>test</AnalyticsProvider>));
      expect(f.create.mock.calls.at(-1)?.[0]).toMatchObject({ ingestPath: undefined });
      act(() => root.render(<AnalyticsProvider ingestPath="/api/cfg/analytics/collect/">test</AnalyticsProvider>));
      const options = f.create.mock.calls.at(-1)?.[0] as {
        ingestPath?: string; getAuthToken: () => string; renewAuth: () => Promise<unknown> | null; getRequestCredentials: () => string;
      };
      expect(options.ingestPath).toBe('/api/cfg/analytics/collect/');
      expect(options.getAuthToken()).toBe('synthetic-token');
      expect(options.renewAuth()).toBeNull();
      f.needsRefresh.mockReturnValueOnce(true);
      expect(options.renewAuth()).toBeInstanceOf(Promise);
      expect(options.getRequestCredentials()).toBe('same-origin');
      expect(f.credentials).toHaveBeenCalledWith('include');
    } finally {
      act(() => root.unmount());
    }
  });

  it('remembers the visit unless it is switched off, and hands on the addresses to leave out', () => {
    f.visit.mockClear();
    const root = createRoot(document.createElement('div'));
    try {
      act(() => root.render(<AnalyticsProvider>test</AnalyticsProvider>));
      expect(f.visit).toHaveBeenLastCalledWith({});
      act(() => root.render(<AnalyticsProvider visit={false}>test</AnalyticsProvider>));
      expect(f.visit).toHaveBeenCalledTimes(1);
      const rule = { private: [/^\/shared\//] };
      act(() => root.render(<AnalyticsProvider visit={rule}>test</AnalyticsProvider>));
      expect(f.visit).toHaveBeenLastCalledWith(rule);
      act(() => root.render(<AnalyticsProvider visit={{ ...rule }}>test</AnalyticsProvider>));
      expect(f.visit).toHaveBeenCalledTimes(2);
    } finally {
      act(() => root.unmount());
    }
  });

  it('a page rule written inline does not start analytics again, and the newest one counts', () => {
    f.google.mockClear();
    const root = createRoot(document.createElement('div'));
    const show = (to: string) => act(() => root.render(<AnalyticsProvider trackingId="G-TEST" googlePage={() => to}>test</AnalyticsProvider>));
    try {
      show('/one');
      show('/two');
      expect(f.google).toHaveBeenCalledTimes(1);
      const { page } = f.google.mock.calls[0]?.[0] as { page: (path: string) => string | null };
      expect(page('/secret')).toBe('/two');
    } finally {
      act(() => root.unmount());
    }
  });
});
