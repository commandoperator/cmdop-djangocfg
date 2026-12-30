// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { UserMenu } from '../../layouts/PublicLayout/components/UserMenu';
import { SettingsDialog } from '../../layouts/SettingsLayout/SettingsDialog';
import { AccountAvatarTrigger, AccountFooterTrigger, AccountMenu, accountInitials } from './index';

let currentUser: { email: string; full_name?: string; display_username: string; avatar: null } | null = null;
vi.mock('@djangocfg/api/auth', () => ({
  useCfgRouter: () => ({ push: () => {} }),
  useAuth: () => ({ user: currentUser, isAuthenticated: Boolean(currentUser), routes: { auth: '/auth' }, logout: () => {} }),
}));
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: () => {}, replace: () => {} }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const GROUPS = [{ items: [{ label: 'Billing', href: '/billing' }, { label: 'Team', href: '/team' }] }];

let host: HTMLElement | null = null;
let root: Root | null = null;

beforeAll(() => {
  window.matchMedia = ((query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.scrollIntoView ??= () => {};
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  host = root = null;
  currentUser = null;
  document.body.innerHTML = '';
});

async function mount(node: React.ReactElement) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root!.render(node));
}

async function openMenu() {
  const trigger = host!.querySelector('button')!;
  await act(async () => {
    trigger.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' }));
    trigger.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

const menuText = () => Array.from(document.querySelectorAll('[role="menu"] [role="menuitem"]')).map((e) => e.textContent?.trim());
const menuEl = () => document.querySelector('[role="menu"]') as HTMLElement | null;

describe('AccountMenu', () => {
  it('signed in: groups and Sign out', async () => {
    currentUser = { email: 'a@b.c', display_username: 'Mark', avatar: null };
    await mount(<AccountMenu groups={GROUPS}><AccountAvatarTrigger /></AccountMenu>);
    await openMenu();
    const items = menuText();
    expect(items).toContain('Billing');
    expect(items).toContain('Team');
    expect(items.some((t) => /sign out|log out|logout/i.test(t ?? ''))).toBe(true);
  });

  it('signed out: a sign-in link to the auth route, no menu trigger', async () => {
    await mount(<AccountMenu groups={GROUPS}><AccountAvatarTrigger /></AccountMenu>);
    const a = host!.querySelector('a');
    expect(a?.getAttribute('href')).toBe('/auth');
    expect(host!.querySelector('[aria-haspopup="menu"]')).toBeNull();
  });

  it('signed out: one focusable control, no button inside the link', async () => {
    await mount(<AccountMenu><AccountAvatarTrigger /></AccountMenu>);
    expect(host!.querySelector('a button, button a')).toBeNull();
    expect(host!.querySelectorAll('a[href], button, [tabindex]:not([tabindex="-1"])')).toHaveLength(1);
  });

  it('signed out with authPath: link goes there; signIn="none" renders nothing', async () => {
    await mount(<AccountMenu authPath="/login"><AccountAvatarTrigger /></AccountMenu>);
    expect(host!.querySelector('a')?.getAttribute('href')).toBe('/login');
    act(() => root!.render(<AccountMenu signIn="none"><AccountAvatarTrigger /></AccountMenu>));
    expect(host!.innerHTML).toBe('');
  });

  it('a button named by the person is private, so an error report leaves the name out', async () => {
    currentUser = { email: 'a@b.c', display_username: 'Mark', avatar: null };
    for (const trigger of [<AccountAvatarTrigger key="avatar" />, <AccountFooterTrigger key="footer" />]) {
      await mount(<AccountMenu groups={GROUPS}>{trigger}</AccountMenu>);
      expect(host!.querySelector('[aria-haspopup="menu"]')?.closest('[data-private]')).not.toBeNull();
    }
  });

  it('the avatar and footer triggers open the same items', async () => {
    currentUser = { email: 'a@b.c', display_username: 'Mark', avatar: null };
    await mount(<AccountMenu groups={GROUPS} plan="Pro"><AccountAvatarTrigger /></AccountMenu>);
    await openMenu();
    const fromAvatar = menuText();
    act(() => root?.unmount());
    host?.remove();
    document.body.innerHTML = '';
    await mount(<AccountMenu groups={GROUPS} plan="Pro"><AccountFooterTrigger /></AccountMenu>);
    expect(host!.textContent).toContain('Pro');
    await openMenu();
    expect(menuText()).toEqual(fromAvatar);
  });

  it('side and align are passed to the menu content', async () => {
    currentUser = { email: 'a@b.c', display_username: 'Mark', avatar: null };
    await mount(<AccountMenu side="top" align="start" groups={GROUPS}><AccountFooterTrigger /></AccountMenu>);
    await openMenu();
    const el = menuEl();
    expect(el?.getAttribute('data-side')).toBe('top');
    expect(el?.getAttribute('data-align')).toBe('start');
  });

  it('card header: initials, name, email and plan above a scrolling body; Sign out pinned in the footer', async () => {
    currentUser = { email: 'jane@b.c', display_username: 'Generated42', full_name: 'Jane Cooper', avatar: null };
    await mount(<AccountMenu groups={GROUPS} identity="card" plan="Pro"><AccountAvatarTrigger /></AccountMenu>);
    await openMenu();
    const header = menuEl()!.querySelector('[data-slot="account-header"]')!;
    expect(header.textContent).toContain('JC');
    expect(header.textContent).toContain('Jane Cooper');
    expect(header.textContent).not.toContain('Generated42');
    expect(header.textContent).toContain('jane@b.c');
    expect(header.textContent).toContain('Pro');
    const scroll = menuEl()!.querySelector('[data-slot="menu-scroll"]')!;
    expect(scroll.textContent).toContain('Billing');
    expect(scroll.textContent).not.toMatch(/sign out/i);
    const footer = menuEl()!.querySelectorAll('[data-slot="menu-footer"] [role="menuitem"]');
    expect(footer).toHaveLength(1);
  });

  it('an RTL menu language mirrors the panel', async () => {
    currentUser = { email: 'a@b.c', display_username: 'Mark', avatar: null };
    const i18n = { locale: 'he', locales: ['he', 'en'], onLocaleChange: () => {} };
    await mount(<AccountMenu i18n={i18n}><AccountAvatarTrigger /></AccountMenu>);
    await openMenu();
    expect(menuEl()?.getAttribute('dir')).toBe('rtl');
  });

  it('accountInitials: two words, an email as the name, and nothing usable', () => {
    expect(accountInitials('Jane Cooper')).toBe('JC');
    expect(accountInitials('jane.cooper@example.com')).toBe('JC');
    expect(accountInitials('mark')).toBe('M');
    expect(accountInitials('  ')).toBe('?');
  });

  it('avatar fallback shows the initial', async () => {
    currentUser = { email: 'zed@b.c', display_username: 'Zed', full_name: 'zed@b.c', avatar: null };
    await mount(<AccountMenu><AccountAvatarTrigger /></AccountMenu>);
    // Drawn by CSS from data-initials, never a text node (axe label-content-name-mismatch on the labelled button).
    expect(host!.querySelector('[data-initials]')?.getAttribute('data-initials')).toBe('Z');
    expect(host!.querySelector('[data-sidebar="topbar-account"]')?.textContent).toBe('');
  });
});

describe('public UserMenu settings', () => {
  it.each(['desktop', 'mobile'] as const)('%s opens the mounted Account dialog and closes on the same page', async (variant) => {
    currentUser = { email: 'a@b.c', display_username: 'Mark', avatar: null };
    const pathname = location.pathname;
    const closeDrawer = vi.fn();
    await mount(<>
      <UserMenu variant={variant} onOpenSettings={closeDrawer} groups={GROUPS} />
      <SettingsDialog builtins={{ account: false }}
        sections={[{ id: 'account', label: 'Account', content: <p>Account panel</p> }]} />
    </>);
    if (variant === 'desktop') await openMenu();
    const actions = [...document.querySelectorAll<HTMLElement>('button, [role="menuitem"]')];
    const launchers = actions.filter((el) => el.textContent?.trim() === 'Settings');
    expect(launchers).toHaveLength(1);
    await act(async () => launchers[0]!.click());
    // The panels come with the first opening.
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')?.textContent).toContain('Account panel'), { timeout: 10_000 });
    expect(closeDrawer).toHaveBeenCalledTimes(1);
    expect(location.hash).toBe('#settings/account');
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(location.pathname).toBe(pathname);
  });

  it.each(['desktop', 'mobile'] as const)('%s keeps the sign-in action for guests', async (variant) => {
    await mount(<><UserMenu variant={variant} authPath="/auth" /><SettingsDialog /></>);
    expect(host!.querySelector('a[href="/auth"]')).not.toBeNull();
    expect(host!.textContent).not.toContain('Settings');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('hides Settings when Account is disabled, the menu opts out, or its dialog unmounts', async () => {
    currentUser = { email: 'a@b.c', display_username: 'Mark', avatar: null };
    const hasAction = () => [...host!.querySelectorAll('button')].some((el) => el.textContent === 'Settings');
    await mount(<><UserMenu variant="mobile" /><SettingsDialog builtins={{ account: false }} /></>);
    expect(hasAction()).toBe(false);
    await act(async () => root!.render(<><UserMenu variant="mobile" settings={false} /><SettingsDialog /></>));
    expect(hasAction()).toBe(false);
    await act(async () => root!.render(<><UserMenu variant="mobile" /><SettingsDialog /></>));
    expect(hasAction()).toBe(true);
    await act(async () => root!.render(<><UserMenu variant="mobile" /></>));
    expect(hasAction()).toBe(false);
  });
});
