// @vitest-environment jsdom
/**
 * Every field for a one-time code has an accessible name in the reader's language. The real ui-core components are
 * drawn, because the name must survive the way down to the one `<input>` under the cells.
 */
import axe from 'axe-core';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';

import { I18nProvider } from '@djangocfg/i18n';
import { ru } from '@djangocfg/i18n/locales';

import { ConnectionsSection } from '../layouts/SettingsLayout/components/ConnectionsSection';
import { TwoFactorSection } from '../layouts/SettingsLayout/components/TwoFactorSection';
import {
  accountApiMock,
  beginTwoFactorChallenge,
  endTwoFactorChallenge,
  MockAuthFormProvider,
  OTPStep,
  secondFactorSession,
  TwoFactorChallengeDialog,
} from '../testing';

vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useRouter: () => ({ push() {}, replace() {}, prefetch() {}, back() {}, forward() {}, refresh() {} }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(() => {
  // What input-otp and the media-query hooks ask of a browser and jsdom does not have.
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  document.elementFromPoint = () => null;
  window.matchMedia = ((query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});

let cleanup: (() => void)[] = [];
afterEach(() => {
  act(() => cleanup.reverse().forEach((undo) => undo()));
  cleanup = [];
});

async function render(node: React.ReactElement) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  cleanup.push(() => { root.unmount(); host.remove(); });
  await act(async () => root.render(<I18nProvider locale="ru" translations={ru}>{node}</I18nProvider>));
}

/** Dialogs are portalled, so the whole body is read. */
async function codeField(selector = 'input[data-input-otp]') {
  const input = await vi.waitFor(async () => {
    await act(async () => {});
    const found = document.body.querySelector<HTMLInputElement>(selector);
    if (!found) throw new Error(`no ${selector} yet`);
    return found;
  });
  const { violations, passes } = await axe.run(document.body, { runOnly: ['label'] });
  expect(violations.flatMap((v) => v.nodes.map((n) => n.html))).toEqual([]);
  expect(passes).toHaveLength(1); // the rule did look at a field
  return input.getAttribute('aria-label');
}

async function press(text: string) {
  const button = await vi.waitFor(async () => {
    await act(async () => {});
    const found = [...document.body.querySelectorAll('button')].find((b) => b.textContent === text && !b.disabled);
    if (!found) throw new Error(`no button "${text}" yet`);
    return found;
  });
  await act(async () => button.click());
}

const auth = ru.layouts.auth;

it('the code step of the sign-in page', async () => {
  await render(<MockAuthFormProvider step="otp" identifier="jane@example.com"><OTPStep /></MockAuthFormProvider>);
  expect(await codeField()).toBe(auth.otp.title);
});

it('the two-factor dialog, by authenticator and by backup code', async () => {
  cleanup.push(endTwoFactorChallenge);
  beginTwoFactorChallenge({ sessionId: 'session' });
  await render(<TwoFactorChallengeDialog onVerified={() => {}} />);
  expect(await codeField()).toBe(auth.twoFactor.subtitle.totp);
  await press(auth.twoFactor.toggle.toBackup);
  expect(await codeField('[role=dialog] input:not([data-input-otp])')).toBe(auth.twoFactor.subtitle.backup);
});

it('the setup of a required second factor', async () => {
  cleanup.push(accountApiMock()(), endTwoFactorChallenge);
  secondFactorSession({ requires_2fa_setup: true, setup_session_id: 'session' });
  beginTwoFactorChallenge({ sessionId: 'session' });
  await render(<TwoFactorChallengeDialog onVerified={() => {}} />);
  expect(await codeField()).toBe(auth.setup.qrCode.confirmPrompt);
});

it('turning the second factor off in Settings', async () => {
  cleanup.push(accountApiMock({ twoFactor: true })());
  await render(<TwoFactorSection />);
  await press('Выключить');
  expect(await codeField()).toMatch(/^Введите 6-значный код/);
});

it('connecting a provider in Settings', async () => {
  cleanup.push(accountApiMock({ twoFactor: true, providers: ['github'] })());
  await render(<ConnectionsSection />);
  await press('Подключить');
  expect(await codeField()).toMatch(/^Введите код .*GitHub/);
});
