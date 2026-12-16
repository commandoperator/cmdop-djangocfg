import type { Meta, StoryObj } from '@storybook/react-vite';
import { Bell, Car, CreditCard, Code2, GitCompare, Heart, KeyRound, ShieldCheck, User, Users } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { AccountMenuButton, UserMenu, type UserMenuProps } from '@djangocfg/layouts';
import { MockAuthProvider, buildMockUser } from '@djangocfg/layouts/testing';
import { I18nProvider } from '@djangocfg/i18n';
import { ar } from '@djangocfg/i18n/locales';
import type { UserProfile } from '@djangocfg/api/auth';

/**
 * The account menu of the public navbar (`UserMenu`, desktop variant), shaped like a real host: two labelled link
 * groups, Language with the current value inline, Sign out pinned last. The identity card and Sign out stay in view
 * at any viewport height; only the rows between them scroll.
 */

const CAR_GROUPS: UserMenuProps['groups'] = [
  {
    title: 'Your cars',
    items: [
      { label: 'My listings', href: '#listings', icon: Car },
      { label: 'Saved', href: '#saved', icon: Heart },
      { label: 'Compare', href: '#compare', icon: GitCompare },
    ],
  },
  {
    title: 'Developers',
    items: [
      { label: 'API keys and plans', href: '#keys', icon: KeyRound },
      { label: 'Developer home', href: '#developers', icon: Code2 },
    ],
  },
];

const ACCOUNT_GROUP: NonNullable<UserMenuProps['groups']>[number] = {
  title: 'Account',
  items: [
    { label: 'Profile', href: '#profile', icon: User },
    { label: 'Billing', href: '#billing', icon: CreditCard },
    { label: 'Notifications', href: '#notifications', icon: Bell },
    { label: 'Security', href: '#security', icon: ShieldCheck },
    { label: 'Team', href: '#team', icon: Users },
  ],
};

/** Desktop viewports for the fit checks; `short` is a laptop with the browser chrome and a docked panel. */
const VIEWPORTS = {
  desktop: { name: 'Desktop (1280x1000)', styles: { width: '1280px', height: '1000px' }, type: 'desktop' },
  short: { name: 'Short desktop (1280x520)', styles: { width: '1280px', height: '520px' }, type: 'desktop' },
} as const;

interface FrameProps extends Omit<UserMenuProps, 'variant' | 'i18n'> {
  user?: Partial<UserProfile>;
  locale?: string;
  locales?: string[];
}

function NavbarFrame({ user, locale = 'en', locales = ['en', 'ru', 'ar'], ...menu }: FrameProps) {
  const [current, setCurrent] = useState(locale);
  return (
    <MockAuthProvider user={buildMockUser(user)}>
      <header className="flex h-14 items-center justify-between border-b border-border px-4">
        <span className="text-sm font-semibold">carapis</span>
        <UserMenu {...menu} i18n={{ locale: current, locales, onLocaleChange: setCurrent }} />
      </header>
    </MockAuthProvider>
  );
}

function ArabicI18n({ children }: { children: ReactNode }) {
  return (
    <I18nProvider locale="ar" translations={ar}>
      <div dir="rtl">{children}</div>
    </I18nProvider>
  );
}

async function openMenu(canvasElement: HTMLElement) {
  const trigger = await within(canvasElement).findByRole('button');
  await userEvent.click(trigger);
  const page = within(canvasElement.ownerDocument.body);
  const menu = await page.findByRole('menu');
  const view = canvasElement.ownerDocument.defaultView!;
  // The panel fades and zooms in; measure and check visibility once it has settled.
  await waitFor(() => expect(view.getComputedStyle(menu).opacity).toBe('1'));
  return { menu, trigger, view };
}

/**
 * Escape closes the menu and returns focus to the avatar. The stories end closed: axe runs after `play`, and an open
 * Radix menu hides the page behind it (`aria-hidden` on the trigger's root), which axe reports as hidden focusable
 * content. The open panel is reviewed in `OpenForReview`.
 */
async function closeMenu(trigger: HTMLElement) {
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(trigger.ownerDocument.querySelector('[role="menu"]')).toBeNull());
  await waitFor(() => expect(trigger).toHaveFocus());
}

/** The panel and its Sign out row sit fully inside the viewport. */
async function expectFitsAndSignOutReachable(menu: HTMLElement, view: Window) {
  const footer = menu.querySelector<HTMLElement>('[data-slot="menu-footer"]')!;
  const signOut = within(footer).getByRole('menuitem');
  await waitFor(() => {
    const panel = menu.getBoundingClientRect();
    expect(panel.top).toBeGreaterThanOrEqual(0);
    expect(panel.bottom).toBeLessThanOrEqual(view.innerHeight);
    const row = signOut.getBoundingClientRect();
    expect(row.height).toBeGreaterThan(0);
    expect(row.top).toBeGreaterThanOrEqual(panel.top);
    expect(row.bottom).toBeLessThanOrEqual(panel.bottom);
  });
  return signOut;
}

const meta = {
  title: 'Packages/Layouts/UserMenu',
  component: NavbarFrame,
  tags: ['contract'],
  parameters: {
    layout: 'fullscreen',
    viewport: { options: VIEWPORTS },
    a11y: { test: 'error' },
  },
  globals: { viewport: { value: 'desktop', isRotated: false } },
  args: { groups: CAR_GROUPS, plan: 'Pro plan' },
} satisfies Meta<typeof NavbarFrame>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A real host's menu on a normal desktop: everything fits without scrolling; Language shows the current value. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const { menu, trigger, view } = await openMenu(canvasElement);
    await expect(view.innerHeight).toBeGreaterThanOrEqual(900);
    await expectFitsAndSignOutReachable(menu, view);
    const scroll = menu.querySelector<HTMLElement>('[data-slot="menu-scroll"]')!;
    await expect(scroll.scrollHeight).toBeLessThanOrEqual(scroll.clientHeight);
    await expect(within(menu).getByText('Your cars')).toBeVisible();
    await expect(within(menu).getByText('Pro plan')).toBeVisible();
    await expect(within(menu).getByRole('menuitem', { name: /language.*english/i })).toBeVisible();
    await closeMenu(trigger);
  },
};

/**
 * A short viewport and more links than fit: the rows between the header and Sign out scroll, the panel stays on
 * screen, and Sign out is visible and reachable by keyboard without scrolling.
 */
export const ShortViewport: Story = {
  globals: { viewport: { value: 'short', isRotated: false } },
  args: { groups: [...(CAR_GROUPS ?? []), ACCOUNT_GROUP] },
  play: async ({ canvasElement }) => {
    const { menu, trigger, view } = await openMenu(canvasElement);
    await expect(view.innerHeight).toBeLessThanOrEqual(560);
    const signOut = await expectFitsAndSignOutReachable(menu, view);
    const scroll = menu.querySelector<HTMLElement>('[data-slot="menu-scroll"]')!;
    await expect(scroll.scrollHeight).toBeGreaterThan(scroll.clientHeight);
    await expect(menu.querySelector('[data-slot="account-header"]')).toBeVisible();
    await userEvent.keyboard('{End}');
    await waitFor(() => expect(signOut).toHaveFocus());
    await closeMenu(trigger);
  },
};

/** A long name and email truncate on one line each; the full text stays in the tooltip. */
export const LongIdentity: Story = {
  args: {
    user: {
      // The menu shows full_name first (profileName), so the long name goes there.
      full_name: 'Maximilian Alexander von Hohenzollern-Sigmaringen',
      display_username: 'Maximilian Alexander von Hohenzollern-Sigmaringen',
      email: 'maximilian.alexander.hohenzollern@enterprise-fleet-holdings.example.com',
    },
    plan: 'Enterprise · Fleet administrator',
  },
  play: async ({ canvasElement }) => {
    const { menu, trigger, view } = await openMenu(canvasElement);
    await expectFitsAndSignOutReachable(menu, view);
    const name = within(menu).getByText(/^Maximilian Alexander/);
    const email = within(menu).getByText(/^maximilian\.alexander/);
    await expect(name).toHaveAttribute('title', 'Maximilian Alexander von Hohenzollern-Sigmaringen');
    await expect(name.scrollWidth).toBeGreaterThan(name.clientWidth);
    await expect(email.scrollWidth).toBeGreaterThan(email.clientWidth);
    await expect(menu.getBoundingClientRect().width).toBeLessThanOrEqual(320);
    await closeMenu(trigger);
  },
};

/** No avatar image: the header shows the initials on a tinted tile. */
export const Initials: Story = {
  args: { user: { display_username: 'Jane Cooper', avatar: null }, plan: null },
  play: async ({ canvasElement }) => {
    const { menu, trigger } = await openMenu(canvasElement);
    const header = menu.querySelector<HTMLElement>('[data-slot="account-header"]')!;
    await expect(within(header).getByText('JC')).toBeVisible();
    await expect(within(header).queryByRole('img')).toBeNull();
    await closeMenu(trigger);
  },
};

/** Right-to-left: the panel mirrors (avatar at the start edge on the right), and still fits. */
export const RightToLeft: Story = {
  args: { locale: 'ar', locales: ['ar', 'en'], user: { full_name: 'ليلى حداد', display_username: 'ليلى حداد', email: 'layla@example.com' } },
  decorators: [(Story) => <ArabicI18n><Story /></ArabicI18n>],
  play: async ({ canvasElement }) => {
    const { menu, trigger, view } = await openMenu(canvasElement);
    await expect(menu).toHaveAttribute('dir', 'rtl');
    await expectFitsAndSignOutReachable(menu, view);
    const header = menu.querySelector<HTMLElement>('[data-slot="account-header"]')!;
    const avatar = header.firstElementChild!.getBoundingClientRect();
    const name = within(header).getByText('ليلى حداد').getBoundingClientRect();
    await expect(avatar.left).toBeGreaterThan(name.left);
    await closeMenu(trigger);
  },
};

/**
 * The open panel, left open for visual review. Axe findings here are shared-token and primitive issues, not this
 * menu's: the dark destructive ink on its focus tint is 4.0:1 (the token is under 4.5:1 across presets, see the
 * Dialog `Destructive` story), Radix hides the page behind a modal menu, and axe does not count roving
 * `tabindex="-1"` rows as keyboard access to the scrolling region (arrow keys scroll it).
 */
export const OpenForReview: Story = {
  parameters: { a11y: { test: 'todo' } },
  play: async ({ canvasElement }) => {
    const { menu, view } = await openMenu(canvasElement);
    await expectFitsAndSignOutReachable(menu, view);
  },
};

/** The open panel on the short viewport with more links than fit: the rows scroll, header and Sign out stay. */
export const OpenShortForReview: Story = {
  parameters: { a11y: { test: 'todo' } },
  globals: { viewport: { value: 'short', isRotated: false } },
  args: { groups: [...(CAR_GROUPS ?? []), ACCOUNT_GROUP] },
  play: async ({ canvasElement }) => {
    const { menu, view } = await openMenu(canvasElement);
    await expectFitsAndSignOutReachable(menu, view);
  },
};

/**
 * The triggers' accessible names, checked by axe with `label-content-name-mismatch` switched on (it is experimental and
 * off by default; hosts such as CarAPIS enable it). Each name must start with what the trigger shows.
 */
const LABEL_RULE = { config: { rules: [{ id: 'label-content-name-mismatch', enabled: true }] }, test: 'error' } as const;

/** Avatar-only trigger (navbars, top bar): initials on screen, the name and "account menu" for assistive tech. */
export const TriggerAvatarOnly: Story = {
  parameters: { a11y: LABEL_RULE },
  args: { user: { display_username: 'Jane Cooper', avatar: null } },
  play: async ({ canvasElement }) => {
    const trigger = await within(canvasElement).findByRole('button', { name: /^Jane Cooper/ });
    // Initials are drawn by CSS from data-initials (no text node), so axe label-content-name-mismatch has nothing to compare.
    await expect(trigger).toHaveTextContent('');
    await expect(trigger.querySelector('[data-initials]')).toHaveAttribute('data-initials', 'JC');
  },
};

/** Name-visible trigger (the sidebar footer row): the visible name is the accessible name. */
export const TriggerNameVisible: Story = {
  parameters: { a11y: LABEL_RULE },
  render: () => (
    <MockAuthProvider user={buildMockUser({ display_username: 'Jane Cooper', avatar: null })}>
      <div className="w-64 p-4">
        <AccountMenuButton variant="row" plan="Pro" />
      </div>
    </MockAuthProvider>
  ),
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('button', { name: /^Jane Cooper/ });
  },
};

/** Avatar-image trigger: the picture's alt must not become visible text that the label then fails to contain. */
export const TriggerAvatarImage: Story = {
  parameters: { a11y: LABEL_RULE },
  args: {
    user: { display_username: 'Jane Cooper' },
    avatarUrl:
      'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2264%22 height=%2264%22%3E%3Crect width=%2264%22 height=%2264%22 fill=%22%234f7cac%22/%3E%3C/svg%3E',
  },
  play: async ({ canvasElement }) => {
    const trigger = await within(canvasElement).findByRole('button', { name: /^Jane Cooper/ });
    await waitFor(() => expect(trigger.querySelector('img')).not.toBeNull());
  },
};
