// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ isAuthenticated: false, status: 'ready' }));
vi.mock('@djangocfg/api/auth', () => ({
  useAuth: () => ({ ...auth, saveRedirectUrl: () => undefined, routes: { auth: '/auth' } }),
  useCfgRouter: () => ({ push: () => undefined }),
}));

import { closeGuestChat, reopenGuestChat } from '../../../chat/store/guest-access';
import { createVisitorStore } from '../../session/threads/visitor';
import { GatedBody } from './assistant-auth-gate';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  auth.isAuthenticated = false;
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  reopenGuestChat();
});

const store = createVisitorStore('gate', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

function access(open: boolean) {
  const fetch = vi.fn(async () => new Response(JSON.stringify({ open, reason: open ? null : 'visitor_budget' }), { status: 200 }));
  return { baseUrl: 'https://api.test', mount: '/cfg/chat', store, fetch: fetch as unknown as typeof globalThis.fetch };
}

async function render(props: Record<string, unknown>) {
  await act(async () => {
    // eslint-disable-next-line react/no-children-prop
    root.render(createElement(GatedBody, { ...props, children: createElement('p', null, 'the chat') }));
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe('GatedBody guestAccess', () => {
  it('shows the chat while guests may write', async () => {
    await render({ guestAccess: access(true) });
    expect(container.textContent).toContain('the chat');
  });

  it('shows sign-in at once when the server says guest chat is spent', async () => {
    await render({ guestAccess: access(false) });
    expect(container.textContent).not.toContain('the chat');
    expect(container.textContent).toContain('Guest chat is used up for today');
    expect(container.querySelector('button')?.textContent).toBe('Sign in');
  });

  it('closes on a refusal mid-chat and keeps the host lock block', async () => {
    await render({ guestAccess: access(true), lock: { content: createElement('div', null, 'host benefits') } });
    expect(container.textContent).toContain('the chat');
    await act(async () => closeGuestChat('visitor_budget'));
    expect(container.textContent).toContain('host benefits');
  });

  it('never gates a signed-in reader', async () => {
    auth.isAuthenticated = true;
    closeGuestChat('visitor_budget');
    await render({ guestAccess: access(false) });
    expect(container.textContent).toContain('the chat');
  });
});
