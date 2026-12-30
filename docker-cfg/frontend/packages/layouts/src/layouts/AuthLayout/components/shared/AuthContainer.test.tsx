// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';

import { AuthContainer } from './AuthContainer';

vi.mock('@djangocfg/api/auth', () => ({ AUTH_CONSTANTS: { EMAIL_OTP_LENGTH: 4, TOTP_LENGTH: 6, BACKUP_CODE_MAX_LENGTH: 12 } }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
});

const entering = (host: HTMLElement) => host.querySelector<HTMLElement>('.auth-container')?.dataset.entering;

it('shows the words of the page at once and animates only the step that follows', async () => {
  const host = document.createElement('div');
  const page = (step: 'identifier' | 'otp') => <AuthContainer key={step} step={step}>Sign in</AuthContainer>;
  host.innerHTML = renderToString(page('identifier'));
  expect(entering(host)).toBe('false');

  const complaints = vi.fn();
  await act(async () => { root = hydrateRoot(host, page('identifier'), { onRecoverableError: complaints }); });
  expect(entering(host)).toBe('false');
  expect(complaints).not.toHaveBeenCalled();

  await act(async () => root?.render(page('otp')));
  expect(entering(host)).toBe('true');
});

it('animates a page that was opened from within the app', async () => {
  const host = document.createElement('div');
  await act(async () => {
    root = createRoot(host);
    root.render(<AuthContainer step="identifier">Sign in</AuthContainer>);
  });
  expect(entering(host)).toBe('true');
});
