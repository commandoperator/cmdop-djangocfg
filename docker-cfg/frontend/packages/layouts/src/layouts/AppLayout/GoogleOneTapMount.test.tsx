// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { GoogleOneTapOptions } from '@djangocfg/api/auth';
import { GoogleOneTapMount } from './GoogleOneTapMount';

const auth = vi.hoisted(() => ({ start: vi.fn(), save: vi.fn(), push: vi.fn(), challenge: null as { sessionId: string } | null, lost: false }));
vi.mock('next/navigation', () => ({ usePathname: () => '/cars' }));
vi.mock('@djangocfg/api/auth', () => ({
  startGoogleOneTap: auth.start,
  useAuth: () => ({ status: 'anonymous', routes: { auth: '/account/login' }, saveRedirectUrl: auth.save }),
  useCfgRouter: () => ({ push: auth.push }),
  useTwoFactorChallenge: () => auth.challenge,
  beginTwoFactorChallenge: (challenge: { sessionId: string }) => { auth.challenge = challenge; },
  dismissOwnedTwoFactorChallenge: () => { auth.challenge = null; },
}));
vi.mock('@djangocfg/i18n', () => ({ useAppT: () => (key: string) => key }));
vi.mock('@djangocfg/ui-core/components', () => ({
  Button: ({ children, onClick }: React.ComponentProps<'button'>) => <button onClick={onClick}>{children}</button>,
  Preloader: ({ text }: { text: string }) => <span role="status">{text}</span>,
}));
vi.mock('../../snippets/TwoFactor/TwoFactorChallengeDialog', () => ({
  get TwoFactorChallengeDialog() {
    if (auth.lost) throw new Error('the file did not come');
    return () => <div role="dialog" />;
  },
}));

let root: Root;
let container: HTMLDivElement;
let options: GoogleOneTapOptions;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.useFakeTimers();
  auth.start.mockImplementation((value: GoogleOneTapOptions) => { options = value; return () => {}; });
  window.history.replaceState(null, '', '/cars?q=ev#results');
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<GoogleOneTapMount config={{ consent: true, paths: ['/cars'] }} />));
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.clearAllMocks();
  Object.assign(auth, { challenge: null, lost: false });
});
it('delays feedback until the credential is being exchanged and avoids flashing for a fast response', () => {
  act(() => vi.advanceTimersByTime(2000));
  expect(container.textContent).toBe('');
  act(() => options.onExchangeStateChange?.('pending'));
  act(() => vi.advanceTimersByTime(299));
  expect(container.textContent).toBe('');
  act(() => options.onExchangeStateChange?.('idle'));
  act(() => vi.advanceTimersByTime(1000));
  expect(container.textContent).toBe('');
});
it.each(['link_not_allowed', 'failed'] as const)('goes straight to sign-in when One Tap cannot finish: %s', state => {
  act(() => options.onExchangeStateChange?.('pending'));
  act(() => vi.advanceTimersByTime(300));
  expect(container.querySelector('[role=status]')?.textContent).toBe('layouts.auth.oauth.signingIn');
  act(() => options.onExchangeStateChange?.(state));
  expect(auth.save).toHaveBeenCalledWith('/cars?q=ev#results');
  expect(auth.push).toHaveBeenCalledTimes(1);
  expect(auth.push).toHaveBeenCalledWith('/account/login');
  // No notice to find and click.
  expect(container.textContent).toBe('');
  expect(container.querySelector('button')).toBeNull();
});
it('brings the dialog when a second factor is asked for', async () => {
  expect(container.querySelector('[role=dialog]')).toBeNull();
  await act(async () => { options.onSecondFactor?.('one'); await vi.advanceTimersByTimeAsync(1000); });
  expect(container.querySelector('[role=dialog]')).not.toBeNull();
  expect(auth.push).not.toHaveBeenCalled();
});
it('sends the person to sign-in when the dialog does not come', async () => {
  auth.lost = true;
  await act(async () => { options.onSecondFactor?.('one'); await vi.advanceTimersByTimeAsync(1000); });
  expect(container.querySelector('[role=dialog]')).toBeNull();
  expect(auth.save).toHaveBeenCalledWith('/cars?q=ev#results');
  expect(auth.push).toHaveBeenCalledExactlyOnceWith('/account/login');
});
