// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { GoogleOneTapOptions } from '@djangocfg/api/auth';
import { GoogleOneTapMount } from './GoogleOneTapMount';

const auth = vi.hoisted(() => ({ start: vi.fn(), save: vi.fn(), push: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => '/cars' }));
vi.mock('@djangocfg/api/auth', () => ({
  startGoogleOneTap: auth.start,
  useAuth: () => ({ status: 'anonymous', routes: { auth: '/account/login' }, saveRedirectUrl: auth.save }),
  useCfgRouter: () => ({ push: auth.push }),
  useTwoFactorChallenge: () => null,
}));
vi.mock('@djangocfg/i18n', () => ({ useAppT: () => (key: string) => key }));
vi.mock('@djangocfg/ui-core/components', () => ({
  Button: ({ children, onClick }: React.ComponentProps<'button'>) => <button onClick={onClick}>{children}</button>,
  Preloader: ({ text }: { text: string }) => <span role="status">{text}</span>,
}));
vi.mock('../../snippets/TwoFactor', () => ({ TwoFactorChallengeDialog: () => null }));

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
it.each(['sign in', 'dismiss'])('offers a neutral choice after refusal: %s', action => {
  act(() => options.onExchangeStateChange?.('pending'));
  act(() => vi.advanceTimersByTime(300));
  expect(container.querySelector('[role=status]')?.textContent).toBe('layouts.auth.oauth.signingIn');
  act(() => options.onExchangeStateChange?.('link_not_allowed'));
  expect(container.querySelector('[role=status]')?.textContent).toBe('layouts.auth.oauth.notice.useOtherMethod');
  expect(auth.push).not.toHaveBeenCalled();
  const buttons = Array.from(container.querySelectorAll('button'));
  expect(buttons.map(b => b.textContent)).toEqual(['layouts.auth.goToSignIn', 'layouts.auth.oauth.notice.dismiss']);
  act(() => buttons[action === 'sign in' ? 0 : 1]!.click());
  expect(container.textContent).toBe('');
  if (action === 'sign in') {
    expect(auth.save).toHaveBeenCalledWith('/cars?q=ev#results');
    expect(auth.push).toHaveBeenCalledWith('/account/login');
  } else {
    expect(auth.push).not.toHaveBeenCalled();
    expect(auth.save).not.toHaveBeenCalled();
  }
});
