// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PwaInstallConfig } from './types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const KEY = 'cfg.ui.pwa_install';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36';

let root: Root | null = null;
let host: HTMLElement;
const addListener = window.addEventListener.bind(window);
let listeners: [string, EventListenerOrEventListenerObject][] = [];

const memory = () => JSON.parse(localStorage.getItem(KEY) ?? '{}');
const offer = () => document.querySelector<HTMLElement>('[data-pwa-install]');
const button = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === text || b.getAttribute('aria-label') === text)!;
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const device = (userAgent: string, wide = false) => {
  Object.defineProperty(navigator, 'userAgent', { value: userAgent, configurable: true });
  window.matchMedia = ((query: string) => ({
    matches: query.includes('coarse') ? !wide : query.includes('min-width') ? wide : false,
    media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => true, onchange: null,
  })) as typeof window.matchMedia;
};
const installEvent = (outcome: 'accepted' | 'dismissed') =>
  Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: vi.fn(async () => {}),
    userChoice: Promise.resolve({ outcome }),
  });

/** A page load: the module state starts anew, the storage stays. */
async function load(config: PwaInstallConfig = {}) {
  act(() => root?.unmount());
  listeners.forEach(([type, listener]) => window.removeEventListener(type, listener));
  listeners = [];
  vi.resetModules();
  vi.spyOn(window, 'addEventListener').mockImplementation((type: string, listener: EventListenerOrEventListenerObject, options?: unknown) => {
    listeners.push([type, listener]);
    addListener(type, listener, options as AddEventListenerOptions);
  });
  const module = await import('./index');
  root = createRoot(host);
  await act(async () => root!.render(<module.PwaInstall name="Acme" {...config} />));
  return module;
}

// The first import compiles the whole tree. On a busy machine that alone outlasts a test's time, and a test that ran out
// goes on in the background and spoils the next ones.
vi.setConfig({ testTimeout: 30_000 });
beforeAll(async () => void (await import('./index')), 60_000);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
  document.head.innerHTML = '<link rel="manifest" href="/manifest.webmanifest">';
  document.body.innerHTML = '<div id="host"></div>';
  host = document.getElementById('host')!;
  window.history.replaceState({}, '', '/');
  delete (window as { __cfgInstallEvent?: unknown }).__cfgInstallEvent;
  device(IPHONE);
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const secondVisit = (more = {}) => localStorage.setItem(KEY, JSON.stringify({ visits: 1, dismissals: 0, ...more }));

describe('PwaInstall: when', () => {
  it('stays away on the first visit and comes on the second, after the delay', async () => {
    await load();
    await wait(20_000);
    expect(offer()).toBeNull();
    sessionStorage.clear();
    await load();
    await wait(7_900);
    expect(offer()).toBeNull();
    await wait(200);
    expect(offer()?.dataset.pwaInstall).toBe('bar');
    expect(memory().visits).toBe(2);
  });

  it('counts one visit per browser session, and one more for a tab that comes back after six hours', async () => {
    await load();
    await load();
    expect(memory().visits).toBe(1);
    vi.setSystemTime(Date.now() + 7 * 60 * 60 * 1000);
    await load();
    expect(memory().visits).toBe(2);
  });

  it('shows nothing without a manifest, to automation, or on a hidden path', async () => {
    secondVisit();
    window.history.replaceState({}, '', '/de/checkout/pay');
    await load({ hideOn: ['/checkout'] });
    await wait(9_000);
    expect(offer()).toBeNull();
    window.history.replaceState({}, '', '/');
    document.head.innerHTML = '';
    await load();
    await wait(9_000);
    expect(offer()).toBeNull();
    document.head.innerHTML = '<link rel="manifest" href="/m">';
    Object.defineProperty(navigator, 'webdriver', { value: true, configurable: true });
    await load();
    await wait(9_000);
    expect(offer()).toBeNull();
    Object.defineProperty(navigator, 'webdriver', { value: false, configurable: true });
  });

  it('comes on the first visit with ?install-prompt=1', async () => {
    window.history.replaceState({}, '', '/?install-prompt=1');
    await load();
    await wait(400);
    expect(offer()).not.toBeNull();
  });

  it('waits while something asked for quiet, and while the Google prompt is open', async () => {
    secondVisit();
    const { pausePwaInstall } = await load();
    let resume = () => {};
    act(() => void (resume = pausePwaInstall()));
    await wait(9_000);
    expect(offer()).toBeNull();
    act(() => resume());
    expect(offer()).not.toBeNull();

    sessionStorage.clear();
    document.body.insertAdjacentHTML('beforeend', '<div id="credential_picker_container"></div>');
    await load();
    await wait(12_000);
    expect(offer()).toBeNull();
    document.getElementById('credential_picker_container')!.remove();
    await wait(2_100);
    expect(offer()).not.toBeNull();
  });

  it('renders nothing on the server', async () => {
    const { PwaInstall } = await load();
    expect(renderToString(<PwaInstall name="Acme" />)).toBe('');
  });
});

describe('PwaInstall: answers', () => {
  it('closing is silent for 14 days, the third time for good', async () => {
    secondVisit();
    for (const round of [1, 2, 3]) {
      await load();
      await wait(9_000);
      expect(offer(), `round ${round}`).not.toBeNull();
      await act(async () => button('Close').click());
      expect(offer()).toBeNull();
      expect(memory().dismissals).toBe(round);
      await load();
      await wait(9_000);
      expect(offer()).toBeNull();
      vi.setSystemTime(Date.now() + 15 * 24 * 60 * 60 * 1000);
    }
    await load();
    await wait(9_000);
    expect(offer()).toBeNull();
  });

  it('on an iPhone the bar opens the steps, and "Don\'t show again" there is for good', async () => {
    secondVisit();
    const onEvent = vi.fn();
    await load({ onEvent });
    await wait(9_000);
    await act(async () => button('How to').click());
    expect(document.body.textContent).toContain('Choose Add to Home Screen');
    await act(async () => button("Don't show again").click());
    expect(memory().never).toBe(true);
    expect(onEvent.mock.calls.flat()).toEqual(['shown', 'never']);
  });

  it('Escape inside it closes it', async () => {
    secondVisit();
    await load();
    await wait(9_000);
    await act(async () => void offer()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(offer()).toBeNull();
  });
});

describe('PwaInstall: the browser\'s own dialog', () => {
  beforeEach(() => device(ANDROID));

  it('opens it, and remembers the install', async () => {
    secondVisit();
    const onEvent = vi.fn();
    await load({ onEvent });
    const event = installEvent('accepted');
    act(() => void window.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(true);
    await wait(9_000);
    await act(async () => button('Install').click());
    expect(event.prompt).toHaveBeenCalledTimes(1);
    act(() => void window.dispatchEvent(new Event('appinstalled')));
    expect(memory().installedAt).toBeTypeOf('number');
    expect(onEvent.mock.calls.flat()).toEqual(['shown', 'accepted', 'installed']);
  });

  it('a no in the dialog counts as a no', async () => {
    secondVisit();
    await load();
    act(() => void window.dispatchEvent(installEvent('dismissed')));
    await wait(9_000);
    await act(async () => button('Install').click());
    expect(memory().dismissals).toBe(1);
    expect(offer()).toBeNull();
  });

  it('uses an event the inline script caught before React', async () => {
    const { PWA_CAPTURE_SCRIPT } = await import('./store');
    new Function(PWA_CAPTURE_SCRIPT)();
    window.dispatchEvent(installEvent('accepted'));
    secondVisit();
    await load();
    await wait(9_000);
    expect(button('Install')).toBeDefined();
  });

  it('a fresh event after an uninstall clears the mark', async () => {
    secondVisit({ installedAt: 1 });
    await load();
    act(() => void window.dispatchEvent(installEvent('accepted')));
    await wait(9_000);
    expect(offer()).not.toBeNull();
    expect(memory().installedAt).toBeUndefined();
  });

  it('is a card on a wide screen', async () => {
    device(ANDROID, true);
    secondVisit();
    await load();
    act(() => void window.dispatchEvent(installEvent('accepted')));
    await wait(9_000);
    expect(offer()?.dataset.pwaInstall).toBe('card');
    expect(button("Don't show again")).toBeDefined();
  });
});

describe('PwaInstallButton', () => {
  it('is there at once where an install is possible, and not otherwise', async () => {
    const { PwaInstallButton } = await load();
    await act(async () => root!.render(<PwaInstallButton name="Acme" />));
    expect(button('Install Acme')).toBeDefined();
    await act(async () => button('Install Acme').click());
    expect(document.body.textContent).toContain('Tap Share');
    device(ANDROID);
    const next = await load();
    await act(async () => root!.render(<next.PwaInstallButton name="Acme" />));
    expect(button('Install Acme')).toBeUndefined();
  });
});
