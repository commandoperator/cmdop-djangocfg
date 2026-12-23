// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ isAuthenticated: false, status: 'ready', went: [] as string[] }));
vi.mock('@djangocfg/api/auth', () => ({
  useAuth: () => ({ ...auth, saveRedirectUrl: (url: string) => auth.went.push(url), routes: { auth: '/auth' } }),
  useCfgRouter: () => ({ push: (url: string) => auth.went.push(url) }),
}));
const answers = vi.hoisted(() => ({ done: 0, open: 0 }));
vi.mock('../../../chat/store', () => ({
  useChatStore: () => {
    const row = (state: string, role: string) => ({ role, status: { state } });
    const list = [...Array.from({ length: answers.done }, () => [row('complete', 'user'), row('complete', 'assistant')]).flat(), ...Array.from({ length: answers.open }, () => row('streaming', 'assistant'))];
    const transcript = { ids: list.map((_, i) => String(i)), byId: Object.fromEntries(list.map((m, i) => [String(i), m])) };
    return { subscribe: () => () => undefined, getState: () => ({ transcript }) };
  },
}));

import { GuestInvite, type GuestInviteOptions } from './guest-invite';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function mount() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
}
beforeEach(() => {
  window.localStorage.clear();
  Object.assign(auth, { isAuthenticated: false, status: 'ready', went: [] });
  Object.assign(answers, { done: 3, open: 0 });
  mount();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

const show = (props: GuestInviteOptions = {}) => {
  act(() => root.render(createElement(GuestInvite, props)));
  return container.textContent ?? '';
};
const press = (at: number) => act(() => container.querySelectorAll('button')[at]!.click());

describe('the invitation of a guest', () => {
  it('waits for finished answers', () => {
    Object.assign(answers, { done: 2, open: 1 });
    expect(show()).toBe('');
    expect(show({ after: 2 })).toContain('Sign in to keep this conversation.');
  });

  it('is never shown to a signed-in reader, nor while that is not known yet', () => {
    auth.isAuthenticated = true;
    expect(show()).toBe('');
    Object.assign(auth, { isAuthenticated: false, status: 'resolving' });
    expect(show()).toBe('');
  });

  it('goes to the sign-in page and comes back here, or to the host', () => {
    expect(show({ text: 'Sign in to save cars.' })).toContain('Sign in to save cars.');
    press(0);
    expect(auth.went).toEqual([`${window.location.pathname}${window.location.search}`, '/auth']);
    const own = vi.fn();
    show({ onSignIn: own });
    press(0);
    expect(own).toHaveBeenCalledOnce();
  });

  it('"Not now" is remembered over a reload, for a month', () => {
    show();
    press(1);
    expect(container.textContent).toBe('');
    act(() => root.unmount());
    container.remove();
    mount();
    expect(show()).toBe('');
    act(() => root.unmount());
    vi.useFakeTimers({ now: Date.now() + 31 * 24 * 3600 * 1000, toFake: ['Date'] });
    mount();
    expect(show()).toContain('Sign in');
  });
});
